import { describe, it, expect } from 'vitest';
import { findEnCursoEventToComplete, findAppointmentToComplete } from './agendaStatus';

describe('findAppointmentToComplete', () => {
  const refDate = new Date('2026-10-15T12:00:00');

  it('prioriza la cita exacta por eventId aunque esté en programada o confirmada', () => {
    const events = [
      { id: 'a', patient_id: '100', status: 'programada', start_at: '2026-10-15T09:00:00' },
      { id: 'b', patient_id: '100', status: 'en_curso', start_at: '2026-10-15T10:00:00' },
    ];

    expect(findAppointmentToComplete({ events, patientId: '100', eventId: 'a', referenceDate: refDate })).toMatchObject({ id: 'a' });
  });

  it('encuentra la cita en curso del paciente cuando no llega eventId', () => {
    const events = [
      { id: 'a', patient_id: '100', status: 'programada', start_at: '2026-10-15T09:00:00' },
      { id: 'b', patient_id: '100', status: 'en_curso', start_at: '2026-10-15T09:30:00' },
      { id: 'c', patient_id: '200', status: 'en_curso', start_at: '2026-10-15T08:00:00' },
    ];

    expect(findEnCursoEventToComplete({ events, patientId: '100', referenceDate: refDate })).toMatchObject({ id: 'b' });
  });

  it('encuentra la cita del día de hoy aunque siga en estado programada o confirmada al concluir/cobrar la consulta', () => {
    const events = [
      { id: 'yesterday', patient_id: '100', status: 'programada', start_at: '2026-10-14T11:00:00' },
      { id: 'today-appt', patient_id: '100', status: 'programada', start_at: '2026-10-15T11:00:00' },
      { id: 'tomorrow', patient_id: '100', status: 'confirmada', start_at: '2026-10-16T11:00:00' },
    ];

    expect(findAppointmentToComplete({ events, patientId: '100', referenceDate: refDate })).toMatchObject({ id: 'today-appt' });
  });

  it('coincide también por clientId vinculado cuando el paciente también es cliente de gimnasio', () => {
    const events = [
      { id: 'gym-nutri', client_id: 'client-55', patient_id: null, status: 'confirmada', start_at: '2026-10-15T13:00:00' },
    ];

    expect(findAppointmentToComplete({
      events,
      patientId: 'patient-99',
      clientId: 'client-55',
      referenceDate: refDate,
    })).toMatchObject({ id: 'gym-nutri' });
  });

  it('ignora citas que ya están canceladas, ausentes o realizadas', () => {
    const events = [
      { id: 'done', patient_id: '100', status: 'realizada', start_at: '2026-10-15T10:00:00' },
      { id: 'cancelled', patient_id: '100', status: 'cancelada', start_at: '2026-10-15T11:00:00' },
    ];

    expect(findAppointmentToComplete({ events, patientId: '100', referenceDate: refDate })).toBeNull();
  });
});

