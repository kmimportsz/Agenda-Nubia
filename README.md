# Agenda Núbia

Versão candidata para Cloudflare Workers com D1. A distribuição inclui React, os arquivos estáticos, o service worker e a API privada em uma origem exclusiva. O GitHub Pages recebe somente a página de entrada da pasta pages. Essa separação evita compartilhar cookies, localStorage, cache e escopo do service worker com outros projetos publicados pela mesma conta.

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

Antes de liberar, confira o relatório de homologação, o destino workers.dev e a autorização da conta. No GitHub, o ambiente nubia-production precisa do segredo NUBIA_CF_TOKEN com permissões mínimas para implantação e da variável NUBIA_CF_ACCOUNT. Restrinja o ambiente à main. Selecione GitHub Actions como origem do Pages. A variável de repositório NUBIA_APPROVED deve permanecer ausente até a aprovação de todos os testes. Depois de aprovada, a opção true habilita a publicação automática pela main. O fluxo aplica as migrações, publica o Worker e só depois envia pages ao GitHub Pages.

Após verificar a identidade e o HTTPS do Worker publicado, o titular pode executar `node scripts/access.mjs /caminho/privado/novo` em máquina confiável com Wrangler autenticado. O comando cria uma pasta privada externa e cadastra apenas o hash no D1. Proteja acesso.txt como senha, transfira por cofre de senhas e remova a cópia local após a entrega. Em caso de falha de cadastro, o arquivo não comprova ativação. Para revogar, execute o arquivo revogar.sql dessa pasta com Wrangler no D1 da Núbia. A exclusão invalida as sessões vinculadas. Um dispositivo offline pode conservar registros em cache até se reconectar. Use bloqueio do aparelho e encerre a sessão online antes de compartilhar o dispositivo.

## Recuperação

O cron previsto é diário às 06h15 UTC. A cópia lógica no próprio D1 mantém 30 dias, sem links ou sessões. Confira a execução em Workers e as contagens por data e tipo com a consulta abaixo.

```sql
SELECT day,kind,count(*) FROM nubia_backup GROUP BY day,kind ORDER BY day DESC;
```

Antes de restaurar, interrompa escritas e faça uma exportação protegida da situação atual. Confira contagens, integridade e data da cópia. O utilitário scripts/restore.mjs recebe um binding D1 administrativo e o dia ISO. A restauração substitui os dados em lote atômico e avança a revisão. Ele não está exposto na API. Valide os totais e reconcilie filas offline antes de reabrir. Para perda do banco inteiro, verifique separadamente a disponibilidade e a janela do Time Travel da conta. Uma cópia lógica no próprio banco não protege contra exclusão do banco.
