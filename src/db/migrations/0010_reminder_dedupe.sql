-- Corrige a chave de deduplicacao dos lembretes.
--
-- O indice de 0009 nao incluia o canal, pelo que a linha in-app e a linha de email do
-- MESMO lembrete colidiam entre si: o primeiro envio rebentava a meio, depois de ja
-- ter registado a entrada in-app.
--
-- A regra que se queria e "um lembrete por marcacao, tipo e destinatario, em cada
-- canal" — e o canal faz parte da identidade da notificacao, nao um detalhe dela.

DROP INDEX notifications_reminder_uq;

CREATE UNIQUE INDEX notifications_reminder_uq
  ON notifications (appointment_id, type, user_id, channel)
  WHERE appointment_id IS NOT NULL AND type LIKE 'reminder_%';
