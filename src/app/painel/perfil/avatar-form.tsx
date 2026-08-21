'use client'

import { useEffect, useRef, useState } from 'react'
import { Button, Field } from '@/ui/index'
import { ActionForm } from '@/ui/action-form'
import { uploadAvatar, removeAvatar } from './actions'

/**
 * Carregar e enquadrar a foto de perfil.
 *
 * Antes pedia-se um URL, o que exigia ter a foto ja alojada nalgum lado. E mesmo quem
 * tinha punha uma imagem rectangular numa moldura redonda, cortada pelo meio por acaso —
 * o queixo de fora, a cabeca cortada, conforme calhasse.
 *
 * Aqui a moldura mostra exactamente o que vai ficar publicado, ANTES de gravar. O que o
 * ecra envia sao FRACCOES, e nao pixeis: a imagem esta a ser vista redimensionada e o
 * navegador nao sabe a resolucao real. Fraccoes sobrevivem a escala, e sobrevivem a
 * rotacao que o servidor aplica pela orientacao EXIF depois de o ecra ja ter mostrado.
 *
 * Arrastar funciona com rato e com dedo; as setas do teclado fazem o mesmo, para quem
 * nao usa nenhum dos dois. O zoom e um `range`, que ja e navegavel por teclado.
 */

/** Lado da moldura no ecra. */
const FRAME = 260
const NUDGE = 0.02

export function AvatarForm({ avatarUrl }: { avatarUrl: string | null }) {
  const [source, setSource] = useState<string | null>(null)
  const [zoom, setZoom] = useState(1)
  // Posicao do recorte, em fraccoes do espaco que sobra. 0.5 = centrado.
  const [x, setX] = useState(0.5)
  const [y, setY] = useState(0.5)
  const drag = useRef<{ px: number; py: number } | null>(null)
  const frame = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    return () => {
      if (source) URL.revokeObjectURL(source)
    }
  }, [source])

  function choose(file: File | undefined) {
    if (!file) return
    setSource((old) => {
      if (old) URL.revokeObjectURL(old)
      return URL.createObjectURL(file)
    })
    setZoom(1)
    setX(0.5)
    setY(0.5)
  }

  function cancel() {
    setSource(null)
    // Limpar o campo permite voltar a escolher o MESMO ficheiro: sem isto, `change` nao
    // dispara porque o valor nao mudou, e o botao parecia avariado.
    if (fileInput.current) fileInput.current.value = ''
  }

  /**
   * `lado` e o lado do recorte em fraccao da menor dimensao da imagem.
   *
   * Zoom 1 mostra a imagem inteira na menor dimensao; zoom 3 mostra um terco dela. E o
   * inverso do zoom, e e isso que o servidor recebe.
   */
  const size = 1 / zoom
  // Sem margem de manobra (zoom 1) nao ha nada para arrastar.
  const movable = zoom > 1

  function onPointerDown(event: React.PointerEvent) {
    if (!movable) return
    ;(event.currentTarget as Element).setPointerCapture(event.pointerId)
    drag.current = { px: event.clientX, py: event.clientY }
  }

  function onPointerMove(event: React.PointerEvent) {
    if (!drag.current || !frame.current) return
    const box = frame.current.getBoundingClientRect()
    // O deslocamento no ecra converte-se em fraccao do espaco que sobra.
    const span = box.width * (zoom - 1)
    if (span <= 0) return
    const dx = (event.clientX - drag.current.px) / span
    const dy = (event.clientY - drag.current.py) / span
    drag.current = { px: event.clientX, py: event.clientY }
    // Arrastar a imagem para a direita mostra o que estava a esquerda.
    setX((value) => clamp(value - dx))
    setY((value) => clamp(value - dy))
  }

  function onPointerUp() {
    drag.current = null
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (!movable) return
    const moves: Record<string, () => void> = {
      ArrowLeft: () => setX((v) => clamp(v - NUDGE)),
      ArrowRight: () => setX((v) => clamp(v + NUDGE)),
      ArrowUp: () => setY((v) => clamp(v - NUDGE)),
      ArrowDown: () => setY((v) => clamp(v + NUDGE)),
    }
    const move = moves[event.key]
    if (!move) return
    event.preventDefault()
    move()
  }

  return (
    <div className="space-y-4">
      <ActionForm action={uploadAvatar} className="space-y-4">
        {({ pending }) => (
          <>
            {/*
              O campo vive SEMPRE dentro do formulario, mesmo antes de haver recorte: e a
              unica forma de o ficheiro escolhido chegar a submissao sem o copiar a mao
              entre elementos.
            */}
            <input
              ref={fileInput}
              type="file"
              name="ficheiro"
              id="avatar-ficheiro"
              accept="image/jpeg,image/png,image/webp,image/avif"
              onChange={(event) => choose(event.currentTarget.files?.[0])}
              className="sr-only"
            />

            {!source ? (
              <div className="flex items-center gap-4">
                {avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={avatarUrl}
                    alt="A sua foto de perfil"
                    className="size-20 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex size-20 shrink-0 items-center justify-center rounded-full border border-dashed border-line-strong text-center text-xs text-ink-faint">
                    Sem foto
                  </div>
                )}

                <div>
                  <label
                    htmlFor="avatar-ficheiro"
                    className="inline-block cursor-pointer rounded-lg border border-line-strong px-4 py-2 text-sm font-medium hover:border-brand"
                  >
                    {avatarUrl ? 'Mudar foto' : 'Escolher foto'}
                  </label>
                  <p className="mt-2 text-xs text-ink-faint">
                    JPEG, PNG, WebP ou AVIF. Ate 8 MB.
                  </p>
                </div>
              </div>
            ) : (
              <>
                <input type="hidden" name="x" value={x} />
                <input type="hidden" name="y" value={y} />
                <input type="hidden" name="lado" value={size} />

                <p className="text-sm text-ink-soft">
                  Arraste para enquadrar. E isto que vai aparecer no seu perfil.
                </p>

                <div
                  ref={frame}
                  role="group"
                  aria-label="Enquadrar a foto. Use as setas para mover."
                  tabIndex={0}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                  onKeyDown={onKeyDown}
                  style={{ width: FRAME, height: FRAME }}
                  className={
                    'relative overflow-hidden rounded-full border-2 border-line-strong bg-surface ' +
                    'focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-brand ' +
                    (movable ? 'cursor-move touch-none' : 'cursor-default')
                  }
                >
                  {/*
                    `background-size` em percentagem com `background-position` em
                    percentagem reproduz exactamente o `extract` que o servidor faz. Se as
                    duas contas divergissem, o que se ve aqui nao seria o que fica
                    publicado — e todo o proposito deste ecra e que sejam a mesma coisa.
                  */}
                  <div
                    className="absolute inset-0"
                    style={{
                      backgroundImage: `url(${source})`,
                      backgroundRepeat: 'no-repeat',
                      backgroundSize: `${zoom * 100}%`,
                      backgroundPosition: `${x * 100}% ${y * 100}%`,
                    }}
                  />
                </div>

                <Field label="Aproximar">
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.05}
                    value={zoom}
                    onChange={(event) => setZoom(Number(event.currentTarget.value))}
                    className="w-full max-w-64"
                  />
                </Field>

                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={pending}>
                    {pending ? 'A guardar…' : 'Guardar foto'}
                  </Button>
                  <Button type="button" variant="secondary" onClick={cancel}>
                    Cancelar
                  </Button>
                </div>
              </>
            )}
          </>
        )}
      </ActionForm>

      {/* Fora do formulario acima: formularios nao se aninham. */}
      {!source && avatarUrl && (
        <form action={removeAvatar}>
          <button type="submit" className="text-sm text-danger underline">
            Remover foto
          </button>
        </form>
      )}
    </div>
  )
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value))
}
