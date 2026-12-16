# Agenda Núbia

Agenda privada independente, sem portal de clientes, painel de aprovação ou dados da agenda original. Mantém calendário, colagem em lote, edição, histórico, lixeira, lista de espera manual, metas, ticket estimado configurável, registros financeiros, exportação PDF/Excel, sincronização e PWA.

## Antes de publicar
1. Crie um projeto Supabase exclusivo e aplique em ordem as seis migrações. Elas criam o esquema privado agenda_nubia, funções RPC e backups diários. Não aplique ao banco original.
2. Configure as variáveis de .env.example usando somente URL, referência do novo projeto e chave pública/publishable. Nunca use service_role ou secret key no frontend.
3. Gere um token de 32 bytes por meio criptograficamente seguro, calcule SHA-256 dos bytes decodificados e registre somente o hash em agenda_nubia.access_links com role admin. Entregue o link #acesso=TOKEN por canal privado, nunca em commit.
4. Execute npm ci, npm test e npm run build. Teste autenticação, sincronização e regras de acesso em banco vazio. A publicação depende de configurar GitHub Pages.
5. A meta e o ticket de previsão são editáveis no dashboard. Nenhum histórico ou meta cadastrada da agenda anterior foi copiado.

Status: código preparado, não homologado nem conectado ao banco.
