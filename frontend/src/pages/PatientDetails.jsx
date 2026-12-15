import React, { useState, useMemo, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { usePatients, useCreatePayment, useEnrollPatientToGym } from '../hooks/usePatients';
import { useClients, usePlans } from '../hooks/useClients';
import { useEvaluationHistory, useCreateEvaluation, useUpdateEvaluation, useCreateExercisePlan, useExercisePlans } from '../hooks/useNutrition';
import { useCreateAgenda, useAgenda, useUpdateAgenda } from '../hooks/useAgenda';
import { GymCard } from '../components/ui/GymCard';
import { GymButton } from '../components/ui/GymButton';
import { PageHeader } from '../components/ui/PageHeader';
import { ConsultForm } from '../components/ui/ConsultModal/ConsultModal';
import { ConsultationViewer } from '../components/ui/ConsultModal/ConsultationViewer';
import { IconArrowLeft, IconStethoscope, IconCoin, IconCalendar, IconFolder, IconEdit, IconDumbbell, IconCheck } from '@tabler/icons-react';
import toast from 'react-hot-toast';
import { AgendaCalendar } from '../components/ui/AgendaCalendar';
import { ScheduleAppointmentModal } from '../components/ui/ScheduleAppointmentModal';
import { PatientDetailsContent, PatientDetailsModal } from '../components/ui/ConsultModal/PatientDetailsModal';
import { findAppointmentToComplete } from '../lib/agendaStatus';

export default function PatientDetails() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  
  const tabFromQuery = searchParams.get('tab') || location.state?.tab;
  const [activeTab, setActiveTab] = useState(tabFromQuery || 'details');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [slug]);

  useEffect(() => {
    if (tabFromQuery) {
      setActiveTab(tabFromQuery);
    }
  }, [tabFromQuery]);

  const [selectedEvaluationId, setSelectedEvaluationId] = useState(null);
  const [consultKey, setConsultKey] = useState(0);
  const eventIdFromQuery = searchParams.get('eventId') || location.state?.eventId;

  // Find patient by slug (first_name or id)
  const { data: patientsData, isLoading: isLoadingPatients } = usePatients();
  const { data: clientsData, isLoading: isLoadingClients } = useClients(); // ADDED
  
  const patients = Array.isArray(patientsData) ? patientsData : patientsData?.data || [];
  const clients = Array.isArray(clientsData) ? clientsData : clientsData?.data || [];
  
  const patient = useMemo(() => {
    let found = patients.find(p => 
      p.first_name === slug || 
      `${p.id}` === slug || 
      `${p.first_name}-${p.last_name}`.replace(/\s+/g, '-') === slug
    );
    if (found) return { ...found, userType: 'patient' };
    
    found = clients.find(c => 
      c.first_name === slug || 
      `${c.id}` === slug || 
      `${c.first_name}-${c.last_name}`.replace(/\s+/g, '-') === slug
    );
    if (found) return { ...found, userType: 'client' };

    return null;
  }, [patients, clients, slug]);

  const { data: evaluationsData, isLoading: isLoadingEvaluations } = useEvaluationHistory(patient?.id);
  const { data: exercisePlansData } = useExercisePlans(patient?.id);
  const evaluations = Array.isArray(evaluationsData?.data) ? evaluationsData.data : [];
  const exercisePlans = Array.isArray(exercisePlansData?.data) ? exercisePlansData.data : [];

  const selectedEvaluation = useMemo(() => {
    if (!selectedEvaluationId) return null;
    return evaluations.find((evaluation) => evaluation.id === selectedEvaluationId) || null;
  }, [evaluations, selectedEvaluationId]);

  const selectedPlan = useMemo(() => {
    if (!selectedEvaluation) return null;
    return exercisePlans.find((plan) => plan.nutrition_record_id === selectedEvaluation.id) || null;
  }, [exercisePlans, selectedEvaluation]);

  const isAlreadyGymClient = Boolean(
    patient?.gym_client_id || 
    patient?.userType === 'client' || 
    patient?.user_type === 'client' || 
    patient?.gym_plan_name || 
    patient?.plan_name || 
    patient?.initial_origin === 'gimnasio'
  );

  // Modals state
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  
  // Forms state
  const [paymentForm, setPaymentForm] = useState({ amount: '', payment_method: 'cash', notes: '', evaluation_id: null });
  const [initialFormState, setInitialFormState] = useState({
    event_type: 'cita',
    title: '',
    description: '',
    patient_id: null,
    phone: '',
    status: 'programada',
    start_at: '',
    end_at: '',
    metadata: {
      reason: '',
      medium: '',
      with_whom: '',
      location: '',
      reminder_at: '',
    },
  });

  // Mutations
  const createEvaluationMutation = useCreateEvaluation();
  const updateEvaluationMutation = useUpdateEvaluation();
  const createExercisePlanMutation = useCreateExercisePlan();
  const createPaymentMutation = useCreatePayment();
  const createAgendaMutation = useCreateAgenda();
  const updateAgendaMutation = useUpdateAgenda();

  // Gym Enrollment state
  const { data: plansData } = usePlans();
  const planOptions = Array.isArray(plansData?.data) ? plansData.data : [];
  const enrollPatientMutation = useEnrollPatientToGym();
  const [enrollGymForm, setEnrollGymForm] = useState({
    plan_id: '',
    payment_method: 'cash',
    payment_amount: '',
    enrollment_amount: '500'
  });

  const handleEnrollGym = async () => {
    if (!enrollGymForm.plan_id) {
      toast.error('Por favor, selecciona un plan de gimnasio');
      return;
    }
    const selectedPlan = planOptions.find(p => p.id === enrollGymForm.plan_id);
    const requiresEnrollment = selectedPlan?.requires_enrollment !== false;

    try {
      const res = await enrollPatientMutation.mutateAsync({
        patientId: patient.id,
        plan_id: enrollGymForm.plan_id,
        payment_method: enrollGymForm.payment_method,
        payment_amount: Number(enrollGymForm.payment_amount || selectedPlan?.price_monthly || 0),
        enrollment_amount: requiresEnrollment ? Number(enrollGymForm.enrollment_amount || 0) : 0,
      });
      if (res.data?.warning) {
        toast.success('Paciente inscrito al gimnasio exitosamente. ' + res.data.warning);
      } else {
        toast.success('Paciente inscrito al gimnasio exitosamente');
      }
      setActiveTab('details');
    } catch (err) {
      toast.error(err.message || 'Error al inscribir paciente al gimnasio');
    }
  };

  // Agenda state and data
  const [viewDate, setViewDate] = useState(new Date());
  const { data: agendaData } = useAgenda();
  const events = useMemo(() => agendaData?.data || [], [agendaData]);

  const handleSaveConsult = async (payload) => {
    const isClientUser = Boolean(
      patient?.userType === 'client' || 
      patient?.user_type === 'client' || 
      (patient?.gym_client_id && !patient?.id)
    );

    const paymentData = payload?.paymentData;
    const cleanedPayload = {
      ...payload,
      entity_type: isClientUser ? 'gym' : 'consultorio',
      [isClientUser ? 'client_id' : 'patient_id']: patient.id,
      agenda_event_id: eventIdFromQuery || undefined,
      is_paid: Boolean(paymentData && Number(paymentData.amount) > 0),
    };
    delete cleanedPayload.paymentData;

    ['weight_kg', 'height_cm', 'body_fat_pct', 'visceral_fat_pct', 'muscle_mass_kg', 'waist_cm', 'caloric_target', 'protein_target_g', 'carbs_target_g', 'fat_target_g'].forEach((key) => {
      if (cleanedPayload[key]) cleanedPayload[key] = Number(cleanedPayload[key]);
      else delete cleanedPayload[key];
    });

    Object.keys(cleanedPayload).forEach((key) => {
      if (cleanedPayload[key] === '') delete cleanedPayload[key];
    });

    const planData = payload?.plan;
    const hasPlanContent = Boolean(planData && (
      planData?.datosGenerales?.nombre ||
      planData?.datosGenerales?.objetivo ||
      planData?.anotaciones ||
      planData?.observaciones ||
      (Array.isArray(planData?.rutinas) && planData.rutinas.some(r =>
        Object.values(r.dias || {}).some(Boolean) ||
        r.ejercicios?.some(e => e.series || e.repeticiones || e.descanso)
      )) ||
      Object.values(planData?.cardio || {}).some((value) => value && value !== '')
    ));

    try {
      const savedEvaluation = await createEvaluationMutation.mutateAsync(cleanedPayload);

      if (hasPlanContent) {
        const content = planData?.content || {
          datosGenerales: planData?.datosGenerales || {},
          rutinas: planData?.rutinas || [],
          cardio: planData?.cardio || {},
          anotaciones: planData?.anotaciones || '',
          observaciones: planData?.observaciones || '',
        };

        await createExercisePlanMutation.mutateAsync({
          entity_type: isClientUser ? 'gym' : 'consultorio',
          [isClientUser ? 'client_id' : 'patient_id']: patient.id,
          nutrition_record_id: savedEvaluation?.data?.id || savedEvaluation?.id || null,
          month_year: planData?.month_year || new Date().toISOString().slice(0, 7),
          content,
        });
      }

      if (paymentData && Number(paymentData.amount) > 0) {
        const paymentPayload = {
          entity_type: isClientUser ? 'gym' : 'consultorio',
          [isClientUser ? 'client_id' : 'patient_id']: patient.id,
          agenda_event_id: eventIdFromQuery || undefined,
          amount: Number(paymentData.amount),
          payment_method: paymentData.payment_method || 'cash',
          payment_type: 'nutrition_consult',
          notes: paymentData.notes || `Cobro de consulta de ${patient.first_name} ${patient.last_name || ''}`.trim()
        };
        await createPaymentMutation.mutateAsync(paymentPayload);
        toast.success(`Consulta guardada y pago registrado exitosamente ($${paymentPayload.amount} MXN)`);
      } else {
        toast.success(hasPlanContent ? 'Consulta y plan guardados exitosamente' : 'Expediente registrado exitosamente');
      }

      const agendaEventToComplete = findAppointmentToComplete({
        events,
        patientId: patient?.id,
        clientId: patient?.gym_client_id || patient?.client_id || null,
        eventId: eventIdFromQuery,
      });

      if (agendaEventToComplete) {
        try {
          await updateAgendaMutation.mutateAsync({
            id: agendaEventToComplete.id,
            payload: { status: 'realizada' },
          });
          toast.success('Cita marcada como concretada en la agenda');
        } catch (agendaError) {
          console.warn('No se pudo cerrar la cita en la agenda:', agendaError);
        }
      }

      setConsultKey((prev) => prev + 1);
      setActiveTab('history');
    } catch (error) {
      toast.error(error.message || 'Error al guardar el expediente');
      throw error;
    }
  };

  const handleSavePayment = async () => {
    const isClientUser = Boolean(
      patient?.userType === 'client' || 
      patient?.user_type === 'client' || 
      (patient?.gym_client_id && !patient?.id)
    );

    const payload = {
      entity_type: isClientUser ? 'gym' : 'consultorio',
      [isClientUser ? 'client_id' : 'patient_id']: patient.id,
      agenda_event_id: eventIdFromQuery || undefined,
      amount: Number(paymentForm.amount),
      payment_method: paymentForm.payment_method,
      payment_type: 'nutrition_consult',
      notes: paymentForm.notes || `Cobro de consulta de ${patient.first_name} ${patient.last_name || ''}`.trim()
    };
    
    if (!payload.amount || payload.amount <= 0) {
      toast.error('El monto debe ser mayor a 0');
      return;
    }

    try {
      await createPaymentMutation.mutateAsync(payload);
      if (paymentForm.evaluation_id) {
        await updateEvaluationMutation.mutateAsync({
          recordId: paymentForm.evaluation_id,
          data: { is_paid: true }
        });
      }

      const agendaEventToComplete = findAppointmentToComplete({
        events,
        patientId: patient?.id,
        clientId: patient?.gym_client_id || patient?.client_id || null,
        eventId: eventIdFromQuery,
      });

      if (agendaEventToComplete) {
        try {
          await updateAgendaMutation.mutateAsync({
            id: agendaEventToComplete.id,
            payload: { status: 'realizada' },
          });
        } catch (agendaError) {
          console.warn('No se pudo cerrar la cita al cobrar consulta:', agendaError);
        }
      }

      toast.success(`Pago de consulta ($${payload.amount} MXN) registrado exitosamente`);
      setPaymentForm({ amount: '', payment_method: 'cash', notes: '', evaluation_id: null });
      setActiveTab('history');
    } catch (error) {
      toast.error(error.message || 'Error al registrar el pago');
    }
  };

  const handleSaveSchedule = async (form) => {
    try {
      const isClient = patient.userType === 'client';
      await createAgendaMutation.mutateAsync({
        ...form,
        [isClient ? 'client_id' : 'patient_id']: patient.id,
        start_at: new Date(form.start_at).toISOString(),
        end_at: form.end_at ? new Date(form.end_at).toISOString() : null,
      });
      toast.success('Cita agendada exitosamente');
      setScheduleModalOpen(false);
    } catch (err) {
      if (err.status === 409) {
        toast.error('Este horario ya está ocupado. Por favor, elige otro.');
      } else {
        toast.error(err.message || 'Error al agendar cita');
      }
    }
  };

  const openNewAppointment = (day) => {
    const d = new Date(day);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(new Date().getHours()).padStart(2, '0');
    const min = String(new Date().getMinutes()).padStart(2, '0');

    setInitialFormState({
        event_type: 'cita',
        title: `${patient.first_name} ${patient.last_name || ''}`.trim(),
        description: '',
        patient_id: patient.id,
        phone: patient.phone,
        status: 'programada',
        start_at: `${yyyy}-${mm}-${dd}T${hh}:${min}`,
        end_at: '',
        metadata: {
            reason: '',
            medium: '',
            with_whom: '',
            location: '',
            reminder_at: '',
        },
    });
    setScheduleModalOpen(true);
  };

  const openAppointmentDetails = (event) => {
      // For now, just log it. We can implement a detail view later.
      console.log('Event clicked:', event);
      toast.success(`Cita seleccionada: ${event.title}`);
  };

  const navigatePrev = () => {
    setViewDate(d => {
        const newDate = new Date(d);
        newDate.setMonth(newDate.getMonth() - 1);
        return newDate;
    });
  };

  const navigateNext = () => {
    setViewDate(d => {
        const newDate = new Date(d);
        newDate.setMonth(newDate.getMonth() + 1);
        return newDate;
    });
  };

  if (isLoadingPatients || isLoadingClients) {
    return <div className="min-h-screen p-6 flex items-center justify-center text-[var(--color-text)]">Cargando expediente...</div>;
  }

  if (!patient) {
    return (
      <div className="min-h-screen p-6 bg-[var(--color-surface)] flex flex-col items-center justify-center space-y-4">
        <h2 className="text-2xl font-bold text-[var(--color-text)]">Paciente no encontrado</h2>
        <GymButton variant="secondary" onClick={() => navigate(-1)} icon={<IconArrowLeft />}>Volver</GymButton>
      </div>
    );
  }

  return (
    <div className="min-h-screen p-6 bg-[var(--color-surface)] space-y-6">
      <PageHeader
        icon={<IconFolder size={18} />}
        tag="Expediente Clínico"
        title={`Expediente: ${patient.first_name} ${patient.last_name}`}
        subtitle="Gestiona el historial y las consultas de este paciente."
      />

      {/* Estilo de "Carpeta con Pestañas" */}
      <div className="mt-8">
        <div className="flex flex-wrap items-center gap-1 pl-2">
          <button
            onClick={() => setActiveTab('details')}
            className={`px-4 py-2.5 rounded-t-lg text-sm font-bold transition-colors ${
              activeTab === 'details' 
                ? 'bg-[var(--color-card)] text-[var(--color-text)] border-t border-l border-r border-[var(--color-border)] shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.1)]' 
                : 'bg-[var(--color-surface-alt)] text-[var(--color-text-muted)] hover:bg-[var(--color-card-alt)] hover:text-[var(--color-text)] border-t border-l border-r border-transparent'
            }`}
          >
            Detalles del Paciente
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`px-4 py-2.5 rounded-t-lg text-sm font-bold transition-colors ${
              activeTab === 'history' 
                ? 'bg-[var(--color-card)] text-[var(--color-text)] border-t border-l border-r border-[var(--color-border)] shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.1)]' 
                : 'bg-[var(--color-surface-alt)] text-[var(--color-text-muted)] hover:bg-[var(--color-card-alt)] hover:text-[var(--color-text)] border-t border-l border-r border-transparent'
            }`}
          >
            Historial de Consultas
          </button>
          <button
            onClick={() => setActiveTab('consult')}
            className={`px-4 py-2.5 rounded-t-lg text-sm font-bold transition-colors flex items-center gap-1.5 ${
              activeTab === 'consult'
                ? 'bg-[var(--color-card)] text-[var(--color-text)] border-t border-l border-r border-[var(--color-border)] shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.1)]'
                : 'bg-[var(--color-surface-alt)] text-[var(--color-text-muted)] hover:bg-[var(--color-card-alt)] hover:text-[var(--color-text)] border-t border-l border-r border-transparent'
            }`}
          >
            <IconStethoscope size={16} />
            Nueva Consulta
          </button>
          <button
            onClick={() => setActiveTab('schedule')}
            className={`px-4 py-2.5 rounded-t-lg text-sm font-bold transition-colors flex items-center gap-1.5 ${
              activeTab === 'schedule' 
                ? 'bg-[var(--color-card)] text-[var(--color-text)] border-t border-l border-r border-[var(--color-border)] shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.1)]' 
                : 'bg-[var(--color-surface-alt)] text-[var(--color-text-muted)] hover:bg-[var(--color-card-alt)] hover:text-[var(--color-text)] border-t border-l border-r border-transparent'
            }`}
          >
            <IconCalendar size={16} />
            Agendar Cita
          </button>
          <button
            onClick={() => {
              setPaymentForm({ amount: '', payment_method: 'cash', notes: '' });
              setActiveTab('payment');
            }}
            className={`px-4 py-2.5 rounded-t-lg text-sm font-bold transition-colors flex items-center gap-1.5 ${
              activeTab === 'payment' 
                ? 'bg-[var(--color-card)] text-[var(--color-text)] border-t border-l border-r border-[var(--color-border)] shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.1)]' 
                : 'bg-[var(--color-surface-alt)] text-[var(--color-text-muted)] hover:bg-[var(--color-card-alt)] hover:text-[var(--color-text)] border-t border-l border-r border-transparent'
            }`}
          >
            <IconCoin size={16} />
            Cobrar Consulta
          </button>
          {!isAlreadyGymClient && (
            <button
              onClick={() => setActiveTab('enroll_gym')}
              className={`px-4 py-2.5 rounded-t-lg text-sm font-bold transition-colors flex items-center gap-1.5 ${
                activeTab === 'enroll_gym' 
                  ? 'bg-[var(--color-card)] text-[var(--color-text)] border-t border-l border-r border-[var(--color-border)] shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.1)]' 
                  : 'bg-[var(--color-surface-alt)] text-[var(--color-text-muted)] hover:bg-[var(--color-card-alt)] hover:text-[var(--color-text)] border-t border-l border-r border-transparent'
              }`}
            >
              <IconDumbbell size={16} />
              Inscribir a Gimnasio
            </button>
          )}
        </div>
        
        <div className="bg-[var(--color-card)] border border-[var(--color-border)] rounded-b-xl rounded-tr-xl p-6 shadow-lg min-h-[50vh]">
          {activeTab === 'details' && (
            <div className="animate-in fade-in duration-300">
              <div className="flex flex-wrap justify-between items-center gap-3 mb-4 pb-3 border-b border-[var(--color-border)]">
                <h2 className="text-2xl font-bold text-[var(--color-gold)]">Información del Paciente</h2>
                <div className="flex gap-2">
                  <GymButton 
                    variant="gold" 
                    size="sm" 
                    icon={<IconCoin size={16} />} 
                    onClick={() => {
                      setPaymentForm({ amount: '500', payment_method: 'cash', notes: `Cobro de consulta` });
                      setActiveTab('payment');
                    }}
                  >
                    Cobrar Consulta
                  </GymButton>
                  <GymButton variant="primary" size="sm" icon={<IconEdit size={16} />} onClick={() => setIsEditModalOpen(true)}>
                    Editar Paciente
                  </GymButton>
                </div>
              </div>
              <PatientDetailsContent 
                patient={patient} 
                evaluations={evaluations} 
                isLoadingEvaluations={isLoadingEvaluations} 
                showHistory={false} 
              />
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-6 animate-in fade-in duration-300">
              <div className="flex justify-between items-center border-b border-[var(--color-border)] pb-2 mb-4">
                <h2 className="text-2xl font-bold text-[var(--color-gold)]">
                  Historial Médico y Nutricional
                </h2>
              </div>
              {isLoadingEvaluations ? (
                <p className="text-[var(--color-text-muted)] text-center py-8">Cargando historial...</p>
              ) : evaluations.length > 0 ? (
                <div className="space-y-4">
                  {evaluations.map((evaluation) => {
                    const isSelected = selectedEvaluationId === evaluation.id;
                    const isPaid = Boolean(evaluation.is_paid);

                    return (
                      <div key={evaluation.id} className="p-5 border border-[var(--color-border)] rounded-xl bg-[var(--color-surface)] shadow-sm hover:shadow-md transition-shadow">
                        <div className="flex justify-between items-center mb-4 border-b border-[var(--color-border)] pb-3">
                          <h3 className="font-bold text-lg text-[var(--color-text)] flex items-center gap-2">
                            <IconStethoscope className="text-[var(--color-success)]" />
                            Consulta del {new Date(evaluation.evaluation_date).toLocaleDateString('es-MX', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).replace(/,/g, '').replace(/\b\w/g, (c) => c.toUpperCase())}
                          </h3>
                          {isPaid ? (
                            <span className="text-xs px-3 py-1 rounded-full font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                              <IconCheck size={14} /> Consulta Pagada
                            </span>
                          ) : (
                            <span className="text-xs px-3 py-1 rounded-full font-bold bg-rose-500/20 text-rose-400 border border-rose-500/30">
                              Consulta no pagada
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 text-sm text-[var(--color-text)]">
                          <div className="bg-[var(--color-card-alt)] p-3 rounded-lg border border-[var(--color-border)] text-center">
                            <span className="block text-xs text-[var(--color-text-muted)] uppercase mb-1">Estatura</span>
                            <span className="font-bold text-base sm:text-lg">{evaluation.height_cm ? `${evaluation.height_cm} cm` : '—'}</span>
                          </div>
                          <div className="bg-[var(--color-card-alt)] p-3 rounded-lg border border-[var(--color-border)] text-center">
                            <span className="block text-xs text-[var(--color-text-muted)] uppercase mb-1">Cintura</span>
                            <span className="font-bold text-base sm:text-lg">{evaluation.waist_cm ? `${evaluation.waist_cm} cm` : '—'}</span>
                          </div>
                          <div className="bg-[var(--color-card-alt)] p-3 rounded-lg border border-[var(--color-border)] text-center">
                            <span className="block text-xs text-[var(--color-text-muted)] uppercase mb-1">Peso</span>
                            <span className="font-bold text-base sm:text-lg">{evaluation.weight_kg ? `${evaluation.weight_kg} kg` : '—'}</span>
                          </div>
                          <div className="bg-[var(--color-card-alt)] p-3 rounded-lg border border-[var(--color-border)] text-center">
                            <span className="block text-xs text-[var(--color-text-muted)] uppercase mb-1">% Grasa</span>
                            <span className="font-bold text-base sm:text-lg">{evaluation.body_fat_pct ? `${evaluation.body_fat_pct}%` : '—'}</span>
                          </div>
                          <div className="bg-[var(--color-card-alt)] p-3 rounded-lg border border-[var(--color-border)] text-center">
                            <span className="block text-xs text-[var(--color-text-muted)] uppercase mb-1">Masa Muscular</span>
                            <span className="font-bold text-base sm:text-lg">{evaluation.muscle_mass_kg ? `${evaluation.muscle_mass_kg} kg` : '—'}</span>
                          </div>
                          <div className="bg-[var(--color-card-alt)] p-3 rounded-lg border border-[var(--color-border)] text-center">
                            <span className="block text-xs text-[var(--color-text-muted)] uppercase mb-1">% Visceral</span>
                            <span className="font-bold text-base sm:text-lg">{evaluation.visceral_fat_pct ? `${evaluation.visceral_fat_pct}%` : '—'}</span>
                          </div>
                        </div>

                        <div className="mt-4 flex justify-end gap-3 items-center">
                          {!isPaid ? (
                            <GymButton
                              variant="gold"
                              size="sm"
                              icon={<IconCoin size={16} />}
                              onClick={() => {
                                const dateStr = new Date(evaluation.evaluation_date).toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' });
                                setPaymentForm({
                                  amount: '500',
                                  payment_method: 'cash',
                                  notes: `Cobro de consulta del ${dateStr}`,
                                  evaluation_id: evaluation.id
                                });
                                setActiveTab('payment');
                              }}
                            >
                              Cobrar esta consulta
                            </GymButton>
                          ) : (
                            <span className="text-xs text-emerald-400 font-semibold flex items-center gap-1 px-2.5 py-1 bg-emerald-500/10 rounded-md border border-emerald-500/20">
                              <IconCheck size={14} /> Cobrado
                            </span>
                          )}
                          <GymButton
                            variant={isSelected ? 'primary' : 'secondary'}
                            onClick={() => setSelectedEvaluationId(isSelected ? null : evaluation.id)}
                          >
                            {isSelected ? 'Ocultar consulta completa' : 'Ver consulta completa'}
                          </GymButton>
                        </div>

                        {isSelected && (
                          <div className="mt-5 rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] p-4">
                            <ConsultationViewer
                              key={evaluation.id}
                              patient={patient}
                              evaluation={evaluation}
                              plan={selectedPlan?.content || null}
                              defaultTab="clinical_history"
                              onClose={() => setSelectedEvaluationId(null)}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-center py-12 bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)]">
                  <IconFolder className="mx-auto text-[var(--color-border)] mb-3" size={48} />
                  <p className="text-lg font-semibold text-[var(--color-text-muted)]">El expediente está vacío</p>
                  <p className="text-sm text-[var(--color-text-muted)]">El paciente no tiene consultas registradas.</p>
                  <GymButton variant="primary" className="mt-4" onClick={() => setActiveTab('consult')}>
                    Iniciar Primera Consulta
                  </GymButton>
                </div>
              )}
            </div>
          )}
          {activeTab === 'payment' && (
            <div className="space-y-6 text-[var(--color-text)] animate-in fade-in duration-300">
              <h2 className="text-2xl font-bold border-b border-[var(--color-border)] pb-2 mb-4 text-[var(--color-gold)]">
                Cobrar Consulta
              </h2>
              <div className="max-w-md space-y-4 bg-[var(--color-surface)] p-6 rounded-lg border border-[var(--color-border)]">
                <div className="space-y-2">
                  <label className="block text-sm font-semibold text-[var(--color-text-muted)]">Monto ($)</label>
                  <input
                    type="number"
                    value={paymentForm.amount}
                    onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                    className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-card-alt)] px-4 py-3 text-[var(--color-text)]"
                    placeholder="Ej. 500"
                  />
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-semibold text-[var(--color-text-muted)]">Método de Pago</label>
                  <select
                    value={paymentForm.payment_method}
                    onChange={(e) => setPaymentForm({ ...paymentForm, payment_method: e.target.value })}
                    className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-card-alt)] px-4 py-3 text-[var(--color-text)]"
                  >
                    <option value="cash">Efectivo</option>
                    <option value="transfer">Transferencia</option>
                    {/* <option value="card">Tarjeta</option> */}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-semibold text-[var(--color-text-muted)]">Notas (opcional)</label>
                  <input
                    type="text"
                    value={paymentForm.notes}
                    onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                    className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-card-alt)] px-4 py-3 text-[var(--color-text)]"
                    placeholder="Detalles del pago"
                  />
                </div>
                <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-[var(--color-border)]">
                  <GymButton variant="secondary" onClick={() => setActiveTab('details')}>Cancelar</GymButton>
                  <GymButton variant="success" onClick={handleSavePayment}>Registrar Pago</GymButton>
                </div>
              </div>
            </div>
          )}

          <div className={`space-y-6 text-[var(--color-text)] ${activeTab === 'consult' ? 'animate-in fade-in duration-300' : 'hidden'}`}>
            <h2 className="text-2xl font-bold border-b border-[var(--color-border)] pb-2 mb-4 text-[var(--color-gold)]">
              Nueva Consulta
            </h2>
            <div className="bg-[var(--color-surface)] p-6 rounded-lg border border-[var(--color-border)]">
              <ConsultForm
                key={`${patient?.id}-${consultKey}`}
                patient={patient}
                evaluations={evaluations}
                onSubmit={handleSaveConsult}
                onCancel={() => {
                  setConsultKey((prev) => prev + 1);
                  setActiveTab('history');
                }}
                submitLabel="Guardar Expediente"
                planSubmitLabel="Guardar Plan"
              />
            </div>
          </div>
          {activeTab === 'schedule' && (
             <div className="space-y-6 text-[var(--color-text)] animate-in fade-in duration-300">
                <div className="flex justify-between items-center">
                    <h2 className="text-2xl font-bold text-[var(--color-gold)]">
                        Calendario de Citas — {viewDate.toLocaleString('es-MX', { month: 'long', year: 'numeric' })}
                    </h2>
                    <div className="flex gap-2">
                        <GymButton onClick={navigatePrev} variant="secondary">Anterior</GymButton>
                        <GymButton onClick={() => setViewDate(new Date())} variant="ghost">Hoy</GymButton>
                        <GymButton onClick={navigateNext} variant="primary">Siguiente</GymButton>
                    </div>
                </div>
                <AgendaCalendar 
                    viewDate={viewDate}
                    events={events}
                    onDayClick={openNewAppointment}
                    onEventClick={openAppointmentDetails}
                />
             </div>
          )}
          {activeTab === 'enroll_gym' && (
            <div className="space-y-4 text-[var(--color-text)] animate-in fade-in duration-300">
              <h2 className="text-xl font-bold border-b border-[var(--color-border)] pb-2 mb-3 text-[var(--color-gold)] font-[var(--font-display)]">
                Inscribir Paciente al Gimnasio (Mensualidad y Anualidad)
              </h2>
              <div className="max-w-lg space-y-4 bg-[var(--color-surface)] p-5 rounded-xl border border-[var(--color-border)] shadow-md">
                {/* Paso 1: Selección de Plan */}
                <div className="space-y-3">
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                    1. Selecciona el Plan de Gimnasio *
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {planOptions.map((plan) => {
                      const isSelected = enrollGymForm.plan_id === plan.id;
                      return (
                        <button
                          key={plan.id}
                          type="button"
                          onClick={() => {
                            setEnrollGymForm({
                              ...enrollGymForm,
                              plan_id: plan.id,
                              payment_amount: String(plan.price_monthly)
                            });
                          }}
                          className={`rounded-[var(--radius-lg)] border p-4 text-left transition ${
                            isSelected
                              ? 'border-[var(--color-gold)] bg-[var(--color-gold)]/10 shadow-[var(--shadow-card)] font-bold'
                              : 'border-[var(--color-border)] bg-[var(--color-card-alt)] hover:border-[var(--color-gold)]'
                          }`}
                        >
                          <p className="text-base text-[var(--color-text)]">{plan.name}</p>
                          <p className="mt-1 text-sm text-[var(--color-gold)]">${plan.price_monthly} MXN / mes</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Paso 2: Desglose de Costos Editables */}
                {enrollGymForm.plan_id && (
                  <div className="grid grid-cols-2 gap-4 pt-2">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-[var(--color-text-muted)]">Costo Mensualidad ($ MXN)</label>
                      <input
                        type="number"
                        value={enrollGymForm.payment_amount}
                        onChange={(e) => setEnrollGymForm({ ...enrollGymForm, payment_amount: e.target.value })}
                        placeholder="0.00"
                        className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-card-alt)] px-4 py-2.5 text-base font-bold text-[var(--color-text)] focus:border-[var(--color-gold)] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-[var(--color-text-muted)]">Costo Inscripción / Anualidad ($ MXN)</label>
                      <input
                        type="number"
                        value={enrollGymForm.enrollment_amount}
                        onChange={(e) => setEnrollGymForm({ ...enrollGymForm, enrollment_amount: e.target.value })}
                        placeholder="500.00"
                        className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-card-alt)] px-4 py-2.5 text-base font-bold text-[var(--color-text)] focus:border-[var(--color-gold)] focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {/* Paso 3: Método de Pago y Total */}
                <div className="grid grid-cols-2 gap-4 items-end pt-2">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[var(--color-text-muted)]">Método de Pago</label>
                    <select
                      value={enrollGymForm.payment_method}
                      onChange={(e) => setEnrollGymForm({ ...enrollGymForm, payment_method: e.target.value })}
                      className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-card-alt)] px-4 py-2.5 text-sm text-[var(--color-text)] font-semibold"
                    >
                      <option value="cash">Efectivo</option>
                      <option value="transfer">Transferencia</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[var(--color-text-muted)]">Total a Cobrar</label>
                    <div className="w-full rounded-[var(--radius-md)] border border-[var(--color-gold)]/40 bg-[var(--color-gold)]/10 px-4 py-2.5 flex items-center justify-end">
                      <span className="text-xl font-extrabold text-[var(--color-gold)] font-[var(--font-display)]">
                        ${((Number(enrollGymForm.payment_amount) || 0) + (Number(enrollGymForm.enrollment_amount) || 0)).toLocaleString('es-MX', { minimumFractionDigits: 2 })} MXN
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-3 pt-4 border-t border-[var(--color-border)]">
                  <GymButton variant="secondary" onClick={() => setActiveTab('details')}>Cancelar</GymButton>
                  <GymButton variant="gold" loading={enrollPatientMutation.isPending} disabled={!enrollGymForm.plan_id} onClick={handleEnrollGym}>
                    Confirmar e Inscribir al Gimnasio
                  </GymButton>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <ScheduleAppointmentModal
        isOpen={scheduleModalOpen}
        onClose={() => setScheduleModalOpen(false)}
        onSubmit={handleSaveSchedule}
        initialFormState={initialFormState}
        patients={[patient].filter(Boolean)}
      />

      <PatientDetailsModal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        patient={patient}
        evaluations={evaluations}
        isLoadingEvaluations={isLoadingEvaluations}
        initialMode="edit"
      />
    </div>
  );
}
