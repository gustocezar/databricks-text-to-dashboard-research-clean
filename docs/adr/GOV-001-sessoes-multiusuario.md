# ADR GOV-001 — persistência de sessões e aceite multiusuário

**Status:** proposto, não aprovado para provisionamento ou execução real
**Data:** 2026-12-20
**Backlog:** B2
**Depende de:** provedor autorizado, configuração externa, identidades reais e revisão de segurança

## 1. Contexto

O BFF usa `express-session` sem configurar um store, portanto o `MemoryStore` padrão não preserva sessões entre reinícios nem oferece estado compartilhado entre réplicas. Os testes atuais cobrem contratos e isolamento de sessões demo, mas a cobertura real utilizou uma identidade.

No Databricks Apps, `requestAuth` deriva a autenticação dos headers da requisição e o token encaminhado não deve ser persistido. Fora do Apps, a sessão contém tokens OAuth e refresh token quando aplicável, elevando os requisitos de proteção do store.

## 2. Decisão proposta

Introduzir um **store externo gerenciado, protegido e compatível com `express-session`**, atrás de uma fábrica de configuração que falha de forma segura em produção distribuída. O desenho de referência usa um serviço PostgreSQL gerenciado para sessões e auditoria transacional, sem provisionar nem escolher um provedor nesta etapa.

Redis ou outro store pode substituir a referência somente por ADR operacional que comprove TTL, revogação, criptografia, rede, backup, latência e compatibilidade. Sessões e auditoria terão políticas de retenção distintas mesmo se usarem o mesmo serviço.

O `MemoryStore` permanece apenas para desenvolvimento/teste explícito. Produção com mais de uma réplica ou exigência de reinício sem perda deve recusar inicialização quando o store externo não estiver configurado e saudável.

**Incremento local em 20/12/2026:** `app/server/session-policy.ts` aplica fail closed na inicialização. Memória em produção exige `ALLOW_SINGLE_INSTANCE_MEMORY_SESSION=true` e uma réplica; `REQUIRE_SHARED_SESSION_STORE=true` ou `BFF_REPLICAS>1` bloqueia a inicialização. Flag/URL de store externo retorna `SESSION_STORE_PROVIDER_NOT_IMPLEMENTED`, sem fallback e sem fingir provider. Isso não implementa persistência, réplicas ou aceite multiusuário.

**Incremento local em 22/12/2026:** um candidato Redis foi implementado em `app/server/session-store.ts`, sem provisionamento. O adaptador conecta antes do listen, aplica TTL de oito horas, exige `rediss://` fora de loopback, recusa indisponibilidade sem fallback e degrada o health sem expor a URL. Testes com backend simulado exercitaram duas instâncias, recriação do BFF, TTL e logout compartilhado. O candidato ainda depende de provedor, rede privada, criptografia em repouso, retenção/backup, custo, segredo fixo gerenciado e revisão operacional; não altera o status de GOV-001 nem substitui réplicas e identidades reais.

## 3. Requisitos do store

- TTL alinhado ao cookie de oito horas, expiração no servidor e limpeza automática.
- `get`, `set`, `destroy`, `regenerate` e `touch` consistentes entre réplicas.
- Logout e revogação efetivos; rotação de segredos sem recuperar sessões antigas indevidamente.
- Rede privada/TLS, identidade de serviço mínima e segredos somente no BFF/secret manager.
- Criptografia em repouso e proteção de campos de tokens no caminho OAuth local; chaves fora do banco.
- Nenhum token, cookie, verifier, state, nonce ou conteúdo sensível em logs e auditoria.
- Timeouts curtos, erro explícito de indisponibilidade e nenhum fallback silencioso para memória.
- Migrações versionadas, backup/retenção aprovados e rollback sem apagar evidências.

## 4. Limites por modalidade

### Databricks Apps

- `x-forwarded-access-token` somente na requisição e em memória.
- O store pode guardar somente estado não sensível necessário, como IDs de conversas autorizados, após revisão de minimização.
- A identidade efetiva continua derivada dos headers confiáveis da plataforma; o cookie sozinho não autentica.
- Não hospedar o webhook do Teams atrás do proxy autenticado do Apps.

### React+BFF local/externo

- Access/refresh tokens continuam somente no BFF; se a sessão externa os contiver, exige proteção de campos e chave gerenciada.
- Login regenera o identificador da sessão; logout destrói o estado no store e limpa o cookie.
- `SESSION_SECRET` fixo e gerenciado em produção; segredo aleatório de desenvolvimento não é estratégia de rotação.

### Demonstração e testes

- `MemoryStore` permitido somente em modo explícito não produtivo.
- Testes com usuários sintéticos não satisfazem nenhum caso do aceite real.

## 5. Sessões, conversas e autorização

O identificador da conversa continua vinculado à sessão e à identidade. A autorização deve ser avaliada no servidor em cada operação; possuir um ID não concede acesso. Uma troca de identidade no mesmo navegador exige regeneração/limpeza do estado e não pode herdar conversas, dados ou permissões.

O armazenamento externo de sessões não cria automaticamente histórico persistente de dashboards. Persistência de conversas, evidências e auditoria são contratos separados, com retenção e minimização próprios.

## 6. Auditoria proposta

Registrar apenas metadados necessários: evento, timestamp, resultado, código seguro, instância, correlação, referência pseudonimizada da identidade e objeto autorizado. Não registrar access/refresh token, cookie, segredo, SQL com dados, linhas retornadas ou narrativa empresarial.

Eventos mínimos: login/logout, expiração/revogação, falha do store, acesso permitido/negado, conversa rejeitada, geração, exportação, importação Power BI e falhas 401/403/429/timeout. A implementação e a retenção dependem de aprovação de segurança.

## 7. Aceite real obrigatório

A matriz executável está em `powerbi-models/analysis/matriz-aceite-multiusuario.json`. O ambiente precisa incluir:

- usuário 1 autorizado;
- usuário 2 autorizado, com permissões distinguíveis quando aplicável;
- identidade 3 sem acesso a um objeto controlado;
- duas réplicas saudáveis do BFF;
- store externo autorizado e possibilidade de reinício controlado;
- observabilidade e auditoria sem segredos.

São obrigatórios isolamento de sessão/conversa/dados, acesso permitido e negado, reinício, réplicas, logout/revogação, 401/403/429, timeout, resultado vazio e inspeção de logs. Qualquer indisponibilidade de store deve produzir falha segura, não autenticação alternativa.

## 8. Testes locais anteriores à liberação

- Adaptador com TTL, serialização, expiração, destroy/regenerate/touch e falha de conexão.
- Duas instâncias do BFF compartilhando somente o store de teste autorizado.
- Reinício sem perda do estado permitido e logout com revogação entre réplicas.
- Troca de identidade sem herança de `conversationIds`.
- Ausência de tokens em payload de auditoria, logs, erros e resposta pública de sessão.
- Configuração de produção rejeita memória, segredo ausente e store indisponível.
- Migração e rollback em banco descartável, sem tocar no ambiente real.

Esses testes preparam o aceite, mas não alteram o estado de GOV-001 para resolvido.

## 9. Alternativas consideradas

- **Manter MemoryStore:** rejeitado para réplicas e reinício; permitido somente em desenvolvimento.
- **Sticky sessions:** não resolve reinício, revogação ou compartilhamento consistente; rejeitado como substituto.
- **Sessão stateless com tokens no cookie:** aumenta exposição e dificulta revogação/minimização; rejeitado.
- **Identidade compartilhada/PAT:** viola a fronteira OAuth/OBO e não comprova autorização por usuário; rejeitado.
- **Redis como padrão imediato:** candidato local implementado em 22/12/2026, mas ainda não escolhido para provisionamento. Só pode ser aprovado após comprovar os requisitos operacionais e os gates deste ADR.

## 10. Gates para mudar o status

1. Provedor, topologia, criptografia, retenção, custo e rollback aprovados.
2. Autorização específica para configurar o store e qualquer recurso externo.
3. Implementação e testes locais concluídos sem fallback para memória.
4. Matriz executada no ambiente real com três identidades e duas réplicas.
5. Evidências de segurança, auditoria e operação revisadas; nenhum token ou dado sensível exposto.
6. Aceite humano de segurança e produto.

Até lá, GOV-001 permanece aberto e B2 bloqueado. Nenhum contrato local será descrito como prova de governança real.

## 11. Artefatos relacionados

- `powerbi-models/analysis/matriz-aceite-multiusuario.json`
- `repo/app/server/app.ts`
- `repo/app/server/apps-auth.ts`
- `repo/app/server/types.ts`
- `repo/docs/ACEITE-FUNCIONAL-GOVERNANCA.md`
