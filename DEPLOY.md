# Deploy — prihora MVP (saecbpa.com)

## O comando

Copie e cole inteiro. Pode correr as vezes que quiser: **não apaga a base de dados.**

```bash
cd /opt/prihora/prihora \
  && git pull --ff-only origin main \
  && docker compose up -d db \
  && npm ci \
  && npm run build \
  && chown -R prihoramvp:prihoramvp .next \
  && npm run db:migrate \
  && systemctl restart prihora-mvp.service
```

Tem de correr como **root** (o `systemctl restart` e o `chown` exigem-no).

Os passos estão ligados por `&&`: se um falhar, os seguintes não correm. Um build
com erro nunca chega a reiniciar o serviço — o site antigo continua no ar.

## O que cada passo faz

| Passo | Porquê |
|---|---|
| `cd /opt/prihora/prihora` | Onde o repositório vive nesta VPS. |
| `git pull --ff-only origin main` | Traz o código novo. O `--ff-only` recusa-se a criar merge commits: se o local tiver divergido, pára em vez de inventar uma junção. |
| `docker compose up -d db` | Garante o Postgres de pé. Se já estiver, não faz nada. |
| `npm ci` | Instala as dependências exactamente como estão no `package-lock.json`. |
| `npm run build` | Compila o Next para `.next/`. |
| `chown -R prihoramvp:prihoramvp .next` | **Não pode saltar este passo.** O build corre como root e deixa centenas de ficheiros em `.next` com dono root; o serviço corre como `prihoramvp` e precisa de escrever em `.next/cache`. Sem o chown, a cache de imagens e de fetch falha em execução. |
| `npm run db:migrate` | Aplica as migrações pendentes. |
| `systemctl restart prihora-mvp.service` | Recarrega o Next com o build novo. |

## Porque é seguro repetir

- **`db:migrate` é idempotente.** Regista cada migração aplicada em `schema_migrations`
  com um checksum e salta as que já correram. Nunca apaga dados. Se uma migração já
  aplicada tiver mudado de conteúdo, ele **falha de propósito** em vez de a reaplicar.
- **`docker compose up -d db` não toca no volume.** Os dados vivem em `prihora-db-data`,
  que sobrevive a recriações do container.
- **O `.env` não é tocado.** Não está sob controlo de versões, portanto o `git pull`
  não lhe mexe.

## Nunca correr em produção

| Comando | O que faz |
|---|---|
| `npm run db:reset` | Apaga e recria o schema. |
| `docker compose down -v` | O `-v` remove o volume — **perde a base de dados inteira**. |

Um `docker compose down` **sem** `-v` é seguro (pára os containers, mantém o volume),
mas não é preciso no deploy.

## Verificar que correu bem

```bash
systemctl is-active prihora-mvp.service
curl -s -o /dev/null -w '%{http_code}\n' https://saecbpa.com/
```

Esperado: `active` e `200`. Se algo falhar, os registos:

```bash
journalctl -u prihora-mvp.service -n 50 --no-pager
```
