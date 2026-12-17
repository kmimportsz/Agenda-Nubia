# Homologação da Agenda Núbia

**Situação** — publicada para homologação física.

## Evidências reproduzíveis

A base foi o commit 6283cbedfda470ed30373f687d7d065f17b96070 do repositório kmimportsz/Agenda-Nubia. O conector Cloudflare confirmou agenda-nubia no ID informado, com zero tabelas no momento da consulta. A homologação usou dados inventados no emulador e no D1 publicado, com limpeza posterior.

| Ensaio | Resultado observado |
| --- | --- |
| npm test | 15 testes aprovados pelo executor Node, contando o agrupamento D1. Nenhuma falha. |
| Colagem | Texto desordenado, datas parciais, WhatsApp, acentos, ambiguidades e duplicidade. Mil registros importados pelo Worker no D1 emulado. |
| Edição | Inclusão, histórico, repetição idempotente, lixeira e recuperação passaram. Duas sessões alterando o mesmo campo resultaram em uma gravação e um conflito. |
| Agenda | Bloqueio, consulta, horário ocupado, duplicidade, lista manual, sinal sem horário, confirmação e exclusão vinculada passaram. |
| Finanças | A meta passou de R$ 0,00 para R$ 137,89 e depois para R$ 215,75. O preço persistiu após fechar o navegador e depois de nova autenticação. Cancelar e excluir retiraram o valor. Reativar e recuperar devolveram o valor. Remarcar transferiu os R$ 215,75 para o mês seguinte. |
| Preço ausente e falhas | Preços antigos marcados como estimativas e atendimentos sem preço ficam fora da previsão. Sinais recebidos continuam registrados. Entradas inválidas e uma tentativa offline preservaram o preço salvo. |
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

## Homologação da publicação

- [Entrada Pages](https://kmimportsz.github.io/Agenda-Nubia/) e [Worker](https://agenda-nubia.km-prospect-ai-app.workers.dev/) verificados por HTTPS. Na primeira publicação, o Worker recebeu a versão bbd3cc5b276d40ccb4d4e194b51d22ff. Acesso pelo campo manual no Chromium e por fragmento no WebKit. Reabertura autenticada, service worker ativo e zero erros JavaScript observados. Instalação e desinstalação via protocolo de desenvolvimento do Chrome em perfil de teste. Em perfil persistente, o Chrome não indicou nenhum impedimento e a PWA foi instalada, iniciada e removida no ambiente de teste.
- Duas sessões independentes no Worker escreveram e consultaram o mesmo atendimento fictício. A leitura após sair e entrar recuperou a versão 2. Sem sessão ou com chave inválida a API respondeu 401.
- [Backup acionado pelo GitHub](https://github.com/kmimportsz/Agenda-Nubia/actions/runs/49696439159) com assinatura OIDC. Os cinco documentos do D1 remoto foram restaurados em Miniflare isolado e comparados integralmente. Após limpeza, a consulta registrou zero documentos ativos, zero cópias fictícias, uma chave cadastrada e zero sessões. A primeira execução pelo horário diário ainda precisa ser observada.
- A conta já atingiu cinco agendamentos gratuitos na Cloudflare. O fluxo backup.yml executa diariamente às 06h15 UTC no GitHub e só pode solicitar uma cópia. Nenhum agendamento de outra aplicação foi modificado.

## Pendências e limites

- Validar Safari em iPhone físico, instalação pela tela de início, armazenamento após encerramento do aplicativo, retomada e reconexão. Repetir em Android físico. WebKit no Linux não substitui o Safari no iOS.
- As edições de atendimentos têm fila offline. Metas, recebimentos e lista de espera podem ser consultados no cache. Alterações nesses dados, bloqueios e consulta atualizada exigem conexão. A cópia offline dos dados fica no armazenamento local do navegador sem criptografia adicional do aplicativo.
- Validar as cotas gratuitas de CPU, leituras, escritas e armazenamento com volume representativo na Cloudflare. O Worker lê o conjunto de registros de negócio quando a revisão muda. O histórico e os recibos crescem com o uso. A homologação local não mede o limite de CPU do plano.
- O segredo NUBIA_CF_TOKEN precisa ser configurado para futuras publicações automáticas do Worker. A cópia de 30 dias no mesmo D1 não é um backup externo.
