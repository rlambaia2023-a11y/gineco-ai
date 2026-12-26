# Gineco-AI

App adaptado de um export do Base44 para hospedagem própria. Sem SDK Base44,
sem `base44 dev`, sem retorno ao Base44.

Frontend Vite + React + Tailwind + shadcn. Backend próprio sem dependências
em `server.mjs`: serve `dist/` com fallback SPA e API em `/api/*` (auth
local, entidades Protocol/Advertisement/SearchHistory, upload, IA).
O arquivo `src/api/base44Client.js` é só um adaptador com o mesmo formato
que as páginas já usavam; ele chama a API própria, não o Base44.

Dados em DATA_DIR ou `/app/data` (volume na Railway). Sem volume, os dados
somem a cada redeploy. IA: só Gemini, sem OpenAI. Com GEMINI_API_KEY usa Gemini (modelo efetivo gemini-3.5-flash-lite em primeiro, sem retry em cota 429); sem chave, o
servidor devolve resposta honesta sem inventar conduta clínica (ver
`server.mjs`, função fallbackAi). Nunca inventar diretriz, artigo ou link.

Login local: e-mail + senha (scrypt). Sem login Google, sem OTP por e-mail.
Cadastro novo nasce pendente e só entra após aprovação do administrador
master na aba Aprovações (decisão de 22/12/2026); conta antiga sem status
continua ativa. API fechada (22/12/2026): IA, protocolos, histórico,
upload, arquivos (`/uploads/`) e entidades exigem login aprovado no
servidor — visitante e pendente recebem 401 antes de qualquer chamada
ao Gemini, sem gastar cota. Arquivo abre pelo Bearer ou pelo cookie
HttpOnly gravado no login (imagem/PDF não mandam cabeçalho); excluir
registro é do master ou de quem criou. Teste: `npm test` (banco
temporário e modelo de IA simulado, sem gastar cota).
Auditoria clínica de acesso e uso (26/12/2026): eventos só de metadado
em `db.eventos_auditoria` (login/logout/falha sem a senha, cadastro
criado/aprovado/recusado com quem fez, caso aberto/criado/editado/
excluído só pelo ID interno, consulta à IA só com tema genérico,
documento PDF baixado só com tipo e nome interno), gravados no
servidor com ator resolvido pelo token, detalhe com lista branca,
IP só como hash e falha de gravação sem quebrar login/caso/IA.
Leitura só do master em `GET /api/admin/auditoria` e na tela
"Auditoria e Uso" (`/Auditoria`, menu só do master). Nunca nome/CPF/
telefone/e-mail de paciente, diagnóstico, texto do caso, resposta da
IA, foto, senha ou token no registro. Sem exclusão automática:
auditoria clínica fica guardada e o prazo de retenção é decisão
pendente de Harrison (não aplicar limpeza de 180 dias).
Redefinição de senha por e-mail ainda não existe; a página de esqueci a
senha diz isso abertamente. Contas admin na interface: rlambaia@yahoo.com
e rlambaia2023@gmail.com.

Deploy: Dockerfile + railway.json, serviço `gineco-ai` na Railway.
