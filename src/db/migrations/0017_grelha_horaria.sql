-- Atendimentos de hora em hora, por omissao.
--
-- RN-045 admite 15, 30 ou 60 minutos, e o valor continua a ser escolhido por cada
-- profissional em /painel/horarios. O que muda e a OMISSAO: era 15, passa a 60.
--
-- A razao e o ecra do cliente. Com grelha de 15 minutos, um dia de trabalho normal
-- produz vinte e oito horas de inicio, e a pessoa que so quer marcar "quinta de manha"
-- recebe uma parede de numeros quase iguais para comparar. De hora em hora, o mesmo dia
-- cabe num relance.
--
-- O que se perde: opcoes de inicio, e nao capacidade. Numa agenda vazia a grelha fina
-- oferece muitos mais pontos de partida, mas o numero de atendimentos que cabem no dia e
-- praticamente o mesmo — o que encolhe e a margem de manobra para encaixar alguem entre
-- dois compromissos ja marcados. Quem trabalha com servicos curtos e agenda apertada
-- tem a definicao a um clique de distancia.

ALTER TABLE professionals ALTER COLUMN slot_granularity_min SET DEFAULT 60;

-- Os perfis existentes acompanham. E uma alteracao visivel para eles, mas o contrario
-- deixaria os que ja ca estao com um ecra de cliente pior do que o de quem chegar
-- amanha, e sem forma de perceberem porque.
UPDATE professionals SET slot_granularity_min = 60 WHERE slot_granularity_min = 15;
