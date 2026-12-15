export function normalizeAgendaEntityId(value) {
  if (value === null || value === undefined || value === '') return null;
  return String(value);
}

const CLOSED_AGENDA_STATUSES = new Set(['cancelada', 'ausente', 'realizada']);
const ACTIVE_CONSULT_STATUSES = new Set(['en_curso', 'en_cita']);

function isSameLocalDay(dateA, dateB) {
  if (!(dateA instanceof Date) || !(dateB instanceof Date)) return false;
  if (isNaN(dateA.getTime()) || isNaN(dateB.getTime())) return false;
  return (
    dateA.getFullYear() === dateB.getFullYear() &&
    dateA.getMonth() === dateB.getMonth() &&
    dateA.getDate() === dateB.getDate()
  );
}

export function findAppointmentToComplete({
  events = [],
  patientId = null,
  clientId = null,
  eventId = null,
  referenceDate = new Date(),
} = {}) {
  if (!Array.isArray(events)) return null;

  const normalizedEventId = normalizeAgendaEntityId(eventId);
  const entityIds = [patientId, clientId]
    .map(normalizeAgendaEntityId)
    .filter(Boolean);

  if (normalizedEventId) {
    const exactEvent = events.find((event) => {
      if (!event || CLOSED_AGENDA_STATUSES.has(event.status)) return false;
      return normalizeAgendaEntityId(event.id) === normalizedEventId;
    });
    if (exactEvent) return exactEvent;
  }

  if (entityIds.length === 0) return null;

  const candidateEvents = events.filter((event) => {
    if (!event || CLOSED_AGENDA_STATUSES.has(event.status)) return false;
    const matchesEntity = [event.patient_id, event.client_id].some((val) => {
      const normalized = normalizeAgendaEntityId(val);
      return normalized && entityIds.includes(normalized);
    });
    if (!matchesEntity) return false;

    const isActivelyInConsult = ACTIVE_CONSULT_STATUSES.has(event.status);
    const isTodayEvent = event.start_at ? isSameLocalDay(new Date(event.start_at), referenceDate) : false;

    return isActivelyInConsult || isTodayEvent;
  });

  if (!candidateEvents.length) return null;

  const refTime = referenceDate instanceof Date && !isNaN(referenceDate.getTime())
    ? referenceDate.getTime()
    : Date.now();

  return [...candidateEvents].sort((a, b) => {
    const aActive = ACTIVE_CONSULT_STATUSES.has(a.status) ? 0 : 1;
    const bActive = ACTIVE_CONSULT_STATUSES.has(b.status) ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;

    const aDiff = Math.abs(new Date(a.start_at).getTime() - refTime);
    const bDiff = Math.abs(new Date(b.start_at).getTime() - refTime);
    return aDiff - bDiff;
  })[0];
}

export function findEnCursoEventToComplete(options = {}) {
  return findAppointmentToComplete(options);
}

