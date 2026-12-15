const { query } = require('../../lib/database');

const createEvent = async (payload) => {
  const res = await query(
    `INSERT INTO agenda (event_type, title, description, patient_id, client_id, phone, status, start_at, end_at, reminder_at, metadata, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
    [
      payload.event_type,
      payload.title,
      payload.description || null,
      payload.patient_id || null,
      payload.client_id || null,
      payload.phone || null,
      payload.status || 'programada',
      payload.start_at,
      payload.end_at || null,
      payload.reminder_at || null,
      payload.metadata || null,
      payload.created_by || null
    ]
  );
  return res.rows[0];
};

const getEvents = async (filters = {}) => {
  let queryText = `
    SELECT a.*, 
           COALESCE(p.first_name, c.first_name) as first_name, 
           COALESCE(p.last_name, c.last_name) as last_name,
           COALESCE(a.patient_id, a.client_id) as patient_id
    FROM agenda a 
    LEFT JOIN patients p ON a.patient_id = p.id
    LEFT JOIN clients c ON a.client_id = c.id
  `;
  const clauses = [];
  const params = [];

  if (filters.start_at) {
    params.push(filters.start_at);
    clauses.push(`a.start_at >= $${params.length}`);
  }
  if (filters.end_at) {
    params.push(filters.end_at);
    clauses.push(`a.start_at <= $${params.length}`);
  }
  if (filters.patient_id) {
    params.push(filters.patient_id);
    clauses.push(`(a.patient_id = $${params.length} OR a.client_id = $${params.length})`);
  }
  if (filters.search) {
    params.push(`%${filters.search}%`);
    const searchClauses = [
      `a.title ILIKE $${params.length}`,
      `a.status ILIKE $${params.length}`,
      `p.first_name ILIKE $${params.length}`,
      `p.last_name ILIKE $${params.length}`,
      `c.first_name ILIKE $${params.length}`,
      `c.last_name ILIKE $${params.length}`,
      `p.first_name || ' ' || p.last_name ILIKE $${params.length}`,
      `c.first_name || ' ' || c.last_name ILIKE $${params.length}`
    ];
    clauses.push(`(${searchClauses.join(' OR ')})`);
  }

  if (clauses.length > 0) {
    queryText += ` WHERE ${clauses.join(' AND ')}`;
  }
  
  queryText += ' ORDER BY a.start_at ASC';

  const res = await query(queryText, params);
  return res.rows;
};

const getEventById = async (id) => {
  const res = await query(
    `SELECT a.*, 
            COALESCE(p.first_name, c.first_name) as first_name, 
            COALESCE(p.last_name, c.last_name) as last_name,
            COALESCE(a.patient_id, a.client_id) as patient_id
     FROM agenda a 
     LEFT JOIN patients p ON a.patient_id = p.id
     LEFT JOIN clients c ON a.client_id = c.id
     WHERE a.id = $1`,
    [id]
  );
  return res.rows[0];
};

const updateEvent = async (id, changes) => {
  const fields = [];
  const params = [];
  Object.entries(changes).forEach(([k, v]) => {
    params.push(v);
    fields.push(`${k} = $${params.length}`);
  });
  if (fields.length === 0) return getEventById(id);
  params.push(id);
  const res = await query(`UPDATE agenda SET ${fields.join(', ')} WHERE id = $${params.length} RETURNING *`, params);
  return res.rows[0];
};

const deleteEvent = async (id) => {
  await query('DELETE FROM agenda WHERE id = $1', [id]);
  return true;
};

const findOverlappingEvents = async (start_at, end_at, excludeEventId = null) => {
  // Checks if an active (non-cancelled) event exists on the exact same date, hour, and minute.
  const params = [start_at];
  let queryText = `
    SELECT * FROM agenda
    WHERE date_trunc('minute', start_at) = date_trunc('minute', $1::timestamptz)
      AND status != 'cancelada'
  `;

  if (excludeEventId) {
    params.push(excludeEventId);
    queryText += ` AND id != $${params.length}`;
  }

  const res = await query(queryText, params);
  return res.rows;
};

/**
 * Marca automáticamente como 'realizada' la cita pendiente del paciente/cliente al concluir o cobrar su consulta.
 * Prioriza:
 *  1) El eventId exacto si viene especificado y no está cancelada/ausente/realizada.
 *  2) Alguna cita 'en_curso' o 'en_cita' activa del paciente/cliente.
 *  3) La cita pendiente del día de hoy (en horario America/Mexico_City) del paciente/cliente.
 */
const completePendingAppointmentForEntity = async (
  { patientId = null, clientId = null, eventId = null } = {},
  dbClient = null
) => {
  const executor = dbClient || { query };

  if (eventId) {
    const byIdRes = await executor.query(
      `UPDATE agenda
       SET status = 'realizada'
       WHERE id = $1
         AND COALESCE(status, 'programada') NOT IN ('cancelada', 'ausente', 'realizada')
       RETURNING *`,
      [eventId]
    );
    if (byIdRes.rows.length > 0) {
      return byIdRes.rows[0];
    }
  }

  const ids = [...new Set([patientId, clientId].filter(Boolean))];
  if (ids.length === 0) return null;

  const findRes = await executor.query(
    `SELECT id
     FROM agenda
     WHERE (patient_id = ANY($1::uuid[]) OR client_id = ANY($1::uuid[]))
       AND COALESCE(status, 'programada') NOT IN ('cancelada', 'ausente', 'realizada')
       AND (
         status IN ('en_curso', 'en_cita')
         OR (start_at AT TIME ZONE 'America/Mexico_City')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'America/Mexico_City')::date
       )
     ORDER BY
       CASE WHEN status IN ('en_curso', 'en_cita') THEN 0 ELSE 1 END ASC,
       ABS(EXTRACT(EPOCH FROM (start_at - CURRENT_TIMESTAMP))) ASC
     LIMIT 1`,
    [ids]
  );

  if (findRes.rows.length === 0) return null;

  const updateRes = await executor.query(
    `UPDATE agenda SET status = 'realizada' WHERE id = $1 RETURNING *`,
    [findRes.rows[0].id]
  );
  return updateRes.rows[0] || null;
};

module.exports = {
  createEvent,
  getEvents,
  getEventById,
  updateEvent,
  deleteEvent,
  findOverlappingEvents,
  completePendingAppointmentForEntity,
};
