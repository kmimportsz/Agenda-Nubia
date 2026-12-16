# Homologação da Agenda Núbia

**Situação** — candidata local. A publicação comercial continua bloqueada.

## Evidências reproduzíveis

A base foi o commit 6283cbedfda470ed30373f687d7d065f17b96070 do repositório kmimportsz/Agenda-Nubia. O conector Cloudflare confirmou agenda-nubia no ID informado, com zero tabelas no momento da consulta. A implementação e as verificações de gravação usaram exclusivamente dados inventados e armazenamento local.

| Ensaio | Resultado observado |
| --- | --- |
| npm test | 13 testes aprovados pelo executor Node, contando o agrupamento D1. Nenhuma falha. |
| Colagem | Texto desordenado, datas parciais, WhatsApp, acentos, ambiguidades e duplicidade. Mil registros importados pelo Worker no D1 emulado. |
| Edição | Inclusão, histórico, repetição idempotente, lixeira e recuperação passaram. Duas sessões alterando o mesmo campo resultaram em uma gravação e um conflito. |
| Agenda | Bloqueio, consulta, horário ocupado, duplicidade, lista manual, sinal sem horário, confirmação e exclusão vinculada passaram. |
| Finanças | Ticket real de R$ 150,15, estimado de R$ 175,00, previsão de R$ 675,31 e recebido de R$ 250,05 no cenário de teste. Rejeitados valor recebido acima do preço e versão antiga da meta. |
| Exportação | Download pelo Chrome for Testing. O texto extraído do PDF e a tabela de strings do XLSX continham o atendimento fictício. |
| Sincronização | Edição offline, fechamento da página, reabertura offline via service worker, reconexão e leitura do mesmo nome em contextos independentes de Chromium e WebKit. |
| Interface | Chrome for Testing em 1280 px, Pixel 7 emulado em 412 px e iPhone 13 emulado em 390 px. Sem transbordamento horizontal na agenda. Axe sem violações nas telas verificadas de metas e agenda. |
| Rede e estabilidade | O roteiro observou erros de página, console e respostas HTTP nas páginas monitoradas. Sem falhas no ensaio final. Medições pontuais locais de abertura, sem garantia de latência em produção. |
| Autenticação | Recusa de acesso sem sessão, chave incorreta, origem alheia e sessão encerrada. Remoção do fragmento e ausência da chave em localStorage. |
| Backup | Duas execuções locais do manipulador no mesmo dia preservaram a primeira cópia. A restauração recuperou os atendimentos e avançou a revisão. Cópia ausente recusada. |
| Compilação | Build Vite, verificação de isolamento e simulação Wrangler concluídos. npm audit --omit=dev informou zero vulnerabilidades conhecidas. |

## Segurança e isolamento

O cliente usa somente /api na própria origem para dados. A API aceita POST JSON de mesma origem, sem permissão CORS para outros sites. Usa consultas parametrizadas, validação de campos, restrições SQLite, lote com revisão e índice único para horários ativos. Os segredos aleatórios de 256 bits são comparados via SHA-256. A sessão de 30 dias usa cookie Secure, HttpOnly e SameSite Strict. A resposta da API usa no-store. O cron exclui sessões expiradas. O frontend não recebe chave administrativa. A busca do build e o manifesto de bindings podem ser conferidos por scripts/check.mjs e pelo dry-run.

Nenhuma operação foi dirigida a arquivos, repositório, dados, credenciais ou serviços da Agenda Gaby. O histórico deste trabalho está no repositório da Núbia. A verificação atesta o escopo das operações executadas, sem auditoria independente de recursos alheios.

## Pendências que impedem a liberação

- Validar Safari em iPhone físico, instalação pela tela de início, armazenamento após encerramento do aplicativo, retomada e reconexão. Repetir em Android físico. WebKit no Linux não substitui o Safari no iOS.
- As edições de atendimentos têm fila offline. Metas, recebimentos e lista de espera podem ser consultados no cache. Alterações nesses dados, bloqueios e consulta atualizada exigem conexão. A cópia offline dos dados fica no armazenamento local do navegador sem criptografia adicional do aplicativo.
- Validar as cotas gratuitas de CPU, leituras, escritas e armazenamento com volume representativo na Cloudflare. O Worker lê o conjunto de registros de negócio quando a revisão muda. O histórico e os recibos crescem com o uso. A homologação local não mede o limite de CPU do plano.
- Configurar os segredos do ambiente de implantação, validar Pages, HTTPS, isolamento do domínio e registros do cron. O D1 remoto não recebeu dados de teste. Não foi emitido um link de produção.
- Confirmar o backup agendado e a recuperação operacional. A cópia de 30 dias no mesmo D1 não é um backup externo.
