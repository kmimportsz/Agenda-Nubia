# Agenda Núbia

Versão publicada para homologação física em [Agenda Núbia](https://kmimportsz.github.io/Agenda-Nubia/). A distribuição inclui React, os arquivos estáticos, o service worker e a API privada em uma origem exclusiva. O GitHub Pages recebe somente a página de entrada da pasta pages. Essa separação evita compartilhar cookies, localStorage, cache e escopo do service worker com outros projetos publicados pela mesma conta.

## Desenvolvimento

Use Node 24 e execute os comandos na raiz do projeto.

```sh
npm ci
npm test
npm run build
node scripts/check.mjs
npx wrangler deploy --dry-run
npx wrangler d1 migrations apply agenda-nubia --local
npx wrangler dev --local --port 8787
```

Para o ensaio visual use um diretório de trabalho descartável e D1 local sem dados pessoais. Em outro terminal, execute também `npx wrangler dev --local --port 8790 --local-protocol https`. Instale os navegadores com `npx playwright install --with-deps chromium webkit` e disponibilize pdftotext. Execute `node tests/browser.mjs`. O ensaio grava dados fictícios apenas no emulador e revoga a chave local ao terminar. Os arquivos exportados ficam em test-results. Para repetir do zero use uma cópia de trabalho limpa.

## Operação

O único binding D1 é agenda-nubia, ID 79c390da-9fd8-4e91-999a-89ae94874797. O esquema é novo. Não existe rotina de cópia de bancos externos. A migração não deve ser usada para importar dados de outra agenda.

A origem do Pages é a raiz da branch gh-pages, que contém somente a entrada pública. A aplicação, a sessão e os dados offline têm origem exclusiva em https://agenda-nubia.km-prospect-ai-app.workers.dev/. A publicação inicial foi feita diretamente pela integração Cloudflare. O GitHub Actions valida a main e sincroniza a entrada. Para novas versões automáticas do Worker, configure o segredo NUBIA_CF_TOKEN no ambiente nubia-production ou em Actions do repositório, com permissão de edição de Workers Scripts e D1 na conta correta. Restrinja a implantação à main e proteja alterações de workflow. O identificador da conta está fixado no fluxo e não autentica requisições. Sem o segredo, o job informa o bloqueio e preserva o Worker publicado.

Após verificar a identidade e o HTTPS do Worker publicado, o titular pode executar `node scripts/access.mjs /caminho/privado/novo` em máquina confiável com Wrangler autenticado. O comando cria uma pasta privada externa e cadastra apenas o hash no D1. Proteja acesso.txt como senha, transfira por cofre de senhas e remova a cópia local após a entrega. Em caso de falha de cadastro, o arquivo não comprova ativação. Para revogar, execute o arquivo revogar.sql dessa pasta com Wrangler no D1 da Núbia. A exclusão invalida as sessões vinculadas. Um dispositivo offline pode conservar registros em cache até se reconectar. Use bloqueio do aparelho e encerre a sessão online antes de compartilhar o dispositivo.

## Recuperação

O [GitHub Actions](https://github.com/kmimportsz/Agenda-Nubia/actions/workflows/backup.yml) solicita o backup diariamente às 06h15 UTC usando OIDC. A execução pode sofrer atrasos e o GitHub pode desativar agendamentos após 60 dias sem atividade no repositório público. Confira periodicamente a execução. A cópia lógica no próprio D1 mantém 30 dias, sem links ou sessões. Confira a execução em Actions e as contagens por data e tipo com a consulta abaixo.

```sql
SELECT day,kind,count(*) FROM nubia_backup GROUP BY day,kind ORDER BY day DESC;
```

Antes de restaurar, interrompa escritas e faça uma exportação protegida da situação atual. Confira contagens, integridade e data da cópia. O utilitário scripts/restore.mjs recebe um binding D1 administrativo e o dia ISO. A restauração substitui os dados em lote atômico e avança a revisão. Ele não está exposto na API. Valide os totais e reconcilie filas offline antes de reabrir. Para perda do banco inteiro, verifique separadamente a disponibilidade e a janela do Time Travel da conta. Uma cópia lógica no próprio banco não protege contra exclusão do banco.
