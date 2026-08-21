'use client'

import { useState, type ReactNode } from 'react'
import { useActionState } from 'react'
import { Button, ErrorState, Field, Input, Notice, Select, Textarea } from '@/ui/index'
import type { AdminResult } from './actions'
import {
  createCategory,
  decideVerification,
  moderatePortfolioItem,
  reactivateProfessional,
  resolveReport,
  setManualBoost,
  setUserStatus,
  startImpersonation,
  suspendProfessional,
  updateCategory,
  updateFeatureFlag,
} from './actions'

const IDLE: AdminResult = { ok: true }

type Action = (prev: AdminResult, form: FormData) => Promise<AdminResult>

/** Base comum: mostra sempre o resultado, para nenhuma decisao de moderacao ficar muda. */
function AdminForm({
  action,
  children,
  className,
}: {
  action: Action
  children: (state: { pending: boolean }) => ReactNode
  className?: string
}) {
  const [result, submit, pending] = useActionState(action, IDLE)

  return (
    <form action={submit} className={className}>
      {children({ pending })}
      {result.message && !result.ok && <ErrorState title={result.message} />}
      {result.message && result.ok && <Notice>{result.message}</Notice>}
    </form>
  )
}

/* -------------------------------------------------------------- moderacao */

/** US-090: aprovar ou rejeitar, e a rejeicao exige motivo. */
export function ModerationDecision({ id, kind }: { id: string; kind: 'portfolio_item' | 'professional' }) {
  const [rejecting, setRejecting] = useState(false)
  const action = kind === 'portfolio_item' ? moderatePortfolioItem : decideVerification
  const approveValue = kind === 'portfolio_item' ? 'approved' : 'verified'

  return (
    <div className="space-y-2">
      {!rejecting ? (
        <div className="flex flex-wrap gap-2">
          <AdminForm action={action}>
            {({ pending }) => (
              <>
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="decisao" value={approveValue} />
                <Button type="submit" disabled={pending}>
                  {pending ? 'A guardar…' : 'Aprovar'}
                </Button>
              </>
            )}
          </AdminForm>
          <Button type="button" variant="danger" onClick={() => setRejecting(true)}>
            Rejeitar
          </Button>
        </div>
      ) : (
        <AdminForm action={action} className="space-y-2">
          {({ pending }) => (
            <>
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="decisao" value="rejected" />
              <Field label="Motivo da rejeicao" hint="Segue para o profissional.">
                <Input name="motivo" required maxLength={500} autoFocus />
                <input type="hidden" name="notas" value="" />
              </Field>
              <div className="flex gap-2">
                <Button type="submit" variant="danger" disabled={pending}>
                  Confirmar rejeicao
                </Button>
                <Button type="button" variant="ghost" onClick={() => setRejecting(false)}>
                  Voltar
                </Button>
              </div>
            </>
          )}
        </AdminForm>
      )}
    </div>
  )
}

/** A rejeicao de um perfil usa `notas`, e nao `motivo`: e la que fica o texto revisto. */
export function VerificationDecision({ id }: { id: string }) {
  const [rejecting, setRejecting] = useState(false)

  if (!rejecting) {
    return (
      <div className="flex flex-wrap gap-2">
        <AdminForm action={decideVerification}>
          {({ pending }) => (
            <>
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="decisao" value="verified" />
              <Button type="submit" disabled={pending}>
                {pending ? 'A guardar…' : 'Verificar'}
              </Button>
            </>
          )}
        </AdminForm>
        <Button type="button" variant="danger" onClick={() => setRejecting(true)}>
          Pedir correcoes
        </Button>
      </div>
    )
  }

  return (
    <AdminForm action={decideVerification} className="space-y-2">
      {({ pending }) => (
        <>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="decisao" value="rejected" />
          <Field label="O que tem de corrigir" hint="Segue para o profissional por email.">
            <Textarea name="notas" required rows={3} maxLength={1000} autoFocus />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="danger" disabled={pending}>
              Enviar
            </Button>
            <Button type="button" variant="ghost" onClick={() => setRejecting(false)}>
              Voltar
            </Button>
          </div>
        </>
      )}
    </AdminForm>
  )
}

/* ----------------------------------------------------------- profissionais */

export function ProfessionalStatusControls({ id, status }: { id: string; status: string }) {
  const [suspending, setSuspending] = useState(false)

  if (status === 'suspended') {
    return (
      <AdminForm action={reactivateProfessional}>
        {({ pending }) => (
          <>
            <input type="hidden" name="id" value={id} />
            <Button type="submit" variant="secondary" disabled={pending}>
              {pending ? 'A reativar…' : 'Reativar'}
            </Button>
          </>
        )}
      </AdminForm>
    )
  }

  if (!suspending) {
    return (
      <Button type="button" variant="danger" onClick={() => setSuspending(true)}>
        Suspender
      </Button>
    )
  }

  return (
    <AdminForm action={suspendProfessional} className="space-y-2">
      {({ pending }) => (
        <>
          <input type="hidden" name="id" value={id} />
          {/* US-092: o profissional e notificado com o motivo. */}
          <Field label="Motivo" hint="O profissional recebe este texto.">
            <Input name="motivo" required minLength={5} maxLength={500} autoFocus />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="danger" disabled={pending}>
              Confirmar suspensao
            </Button>
            <Button type="button" variant="ghost" onClick={() => setSuspending(false)}>
              Voltar
            </Button>
          </div>
        </>
      )}
    </AdminForm>
  )
}

export function ManualBoostForm({ id, value }: { id: string; value: number }) {
  return (
    <AdminForm action={setManualBoost} className="flex items-end gap-2">
      {({ pending }) => (
        <>
          <input type="hidden" name="id" value={id} />
          <label className="text-xs text-ink-faint">
            Destaque
            <Input
              name="destaque"
              type="number"
              min={0}
              max={10}
              step="0.5"
              defaultValue={value}
              className="mt-1 w-20"
            />
          </label>
          <Button type="submit" variant="secondary" disabled={pending}>
            Guardar
          </Button>
        </>
      )}
    </AdminForm>
  )
}

/* ----------------------------------------------------------- utilizadores */

export function UserStatusForm({ id, status }: { id: string; status: string }) {
  const [suspending, setSuspending] = useState(false)

  if (status === 'suspended') {
    return (
      <AdminForm action={setUserStatus}>
        {({ pending }) => (
          <>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="estado" value="active" />
            <Button type="submit" variant="secondary" disabled={pending}>
              Reativar conta
            </Button>
          </>
        )}
      </AdminForm>
    )
  }

  if (!suspending) {
    return (
      <Button type="button" variant="danger" onClick={() => setSuspending(true)}>
        Suspender conta
      </Button>
    )
  }

  return (
    <AdminForm action={setUserStatus} className="space-y-2">
      {({ pending }) => (
        <>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="estado" value="suspended" />
          <Field label="Motivo" hint="As sessoes abertas sao revogadas de imediato.">
            <Input name="motivo" required maxLength={500} autoFocus />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="danger" disabled={pending}>
              Suspender
            </Button>
            <Button type="button" variant="ghost" onClick={() => setSuspending(false)}>
              Voltar
            </Button>
          </div>
        </>
      )}
    </AdminForm>
  )
}

/**
 * Impersonacao de suporte.
 *
 * Doc 09, 9.4: justificacao escrita obrigatoria, registada, e o utilizador e informado.
 * O formulario diz as tres coisas antes de deixar submeter — quem usa isto tem de saber
 * que a pessoa do outro lado vai receber um email.
 */
export function ImpersonateForm({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false)

  if (!open) {
    return (
      <Button type="button" variant="ghost" onClick={() => setOpen(true)}>
        Aceder como {name}
      </Button>
    )
  }

  return (
    <AdminForm action={startImpersonation} className="space-y-2">
      {({ pending }) => (
        <>
          <input type="hidden" name="id" value={id} />
          <Notice>
            O acesso dura 30 minutos, fica registado na auditoria e {name} recebe um email a
            dizer que aconteceu e porque.
          </Notice>
          <Field label="Justificacao" hint="Descreva o caso de suporte. Minimo 10 caracteres.">
            <Textarea name="justificacao" required rows={2} minLength={10} maxLength={500} autoFocus />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>
              {pending ? 'A abrir…' : 'Aceder'}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
          </div>
        </>
      )}
    </AdminForm>
  )
}

/* --------------------------------------------------------------- denuncias */

export function ReportDecision({ id, status }: { id: string; status: string }) {
  const [deciding, setDeciding] = useState<'resolved' | 'dismissed' | null>(null)

  if (status === 'resolved' || status === 'dismissed') return null

  if (!deciding) {
    return (
      <div className="flex flex-wrap gap-2">
        {status === 'open' && (
          <AdminForm action={resolveReport}>
            {({ pending }) => (
              <>
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="estado" value="in_review" />
                <Button type="submit" variant="secondary" disabled={pending}>
                  Assumir
                </Button>
              </>
            )}
          </AdminForm>
        )}
        <Button type="button" onClick={() => setDeciding('resolved')}>
          Resolver
        </Button>
        <Button type="button" variant="ghost" onClick={() => setDeciding('dismissed')}>
          Arquivar
        </Button>
      </div>
    )
  }

  return (
    <AdminForm action={resolveReport} className="space-y-2">
      {({ pending }) => (
        <>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="estado" value={deciding} />
          <Field
            label={deciding === 'resolved' ? 'O que foi feito' : 'Porque e que nao procede'}
            hint="Fica na auditoria."
          >
            <Textarea name="resolucao" required rows={2} maxLength={1000} autoFocus />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>
              Confirmar
            </Button>
            <Button type="button" variant="ghost" onClick={() => setDeciding(null)}>
              Voltar
            </Button>
          </div>
        </>
      )}
    </AdminForm>
  )
}

/* -------------------------------------------------------------- categorias */

export function CategoryForm({ parents }: { parents: { id: string; name: string }[] }) {
  return (
    <AdminForm action={createCategory} className="space-y-3">
      {({ pending }) => (
        <>
          <Field label="Nome">
            <Input name="nome" required maxLength={80} placeholder="Sobrancelhas" />
          </Field>
          <Field label="Slug">
            <Input name="slug" required pattern="[a-z0-9-]{2,60}" placeholder="sobrancelhas" />
          </Field>
          <Field label="Dentro de" hint="A taxonomia tem dois niveis.">
            <Select name="parente" defaultValue="">
              <option value="">Categoria principal</option>
              {parents.map((parent) => (
                <option key={parent.id} value={parent.id}>
                  {parent.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Sinonimos" hint="Separados por virgulas. Alimentam a busca (B4).">
            <Input name="sinonimos" placeholder="design de sobrancelhas, henna" />
          </Field>
          <Field label="Ordem">
            <Input name="ordem" type="number" min={0} max={999} defaultValue={0} />
          </Field>
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? 'A criar…' : 'Criar categoria'}
          </Button>
        </>
      )}
    </AdminForm>
  )
}

export function CategoryRow({
  id,
  name,
  synonyms,
  active,
  sortOrder,
}: {
  id: string
  name: string
  synonyms: string[]
  active: boolean
  sortOrder: number
}) {
  return (
    <AdminForm action={updateCategory} className="flex flex-wrap items-end gap-2">
      {({ pending }) => (
        <>
          <input type="hidden" name="id" value={id} />
          <label className="text-xs text-ink-faint">
            Nome
            <Input name="nome" defaultValue={name} className="mt-1 w-40" />
          </label>
          <label className="flex-1 text-xs text-ink-faint">
            Sinonimos
            <Input name="sinonimos" defaultValue={synonyms.join(', ')} className="mt-1" />
          </label>
          <label className="text-xs text-ink-faint">
            Ordem
            <Input name="ordem" type="number" min={0} defaultValue={sortOrder} className="mt-1 w-20" />
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input type="checkbox" name="ativa" defaultChecked={active} />
            Ativa
          </label>
          <Button type="submit" variant="secondary" disabled={pending}>
            Guardar
          </Button>
        </>
      )}
    </AdminForm>
  )
}

/* ------------------------------------------------------------ feature flags */

export function FeatureFlagForm({
  flagKey,
  enabled,
  zones,
}: {
  flagKey: string
  enabled: boolean
  zones: string[]
}) {
  return (
    <AdminForm action={updateFeatureFlag} className="space-y-3">
      {({ pending }) => (
        <>
          <input type="hidden" name="chave" value={flagKey} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="ativa" defaultChecked={enabled} />
            Ligada
          </label>
          <Field
            label="Zonas"
            hint="Concelhos separados por virgulas. Vazio = todas as zonas."
          >
            <Input name="zonas" defaultValue={zones.join(', ')} placeholder="Lisboa, Porto" />
          </Field>
          <Button type="submit" variant="secondary" disabled={pending}>
            {pending ? 'A guardar…' : 'Guardar'}
          </Button>
        </>
      )}
    </AdminForm>
  )
}
