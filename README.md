# 📄 Resume Builder

Aplicação web completa e moderna para criação, edição e exportação de currículos profissionais, construída com **Next.js**, **React**, **Tailwind CSS**, **Zustand**, **Prisma ORM** e **PostgreSQL**.

---

## ✨ Funcionalidades

- **Edição Interativa em Tempo Real:** Painéis organizados para dados pessoais, objetivos, resumo, escolaridade, cursos, experiências profissionais, idiomas e habilidades técnicas.
- **Modelos de Exportação para PDF:**
  - **Modelo 1 (Clássico / Foto):** Layout tradicional com foto de perfil circular, duas colunas para dados pessoais/objetivos e distribuição harmoniosa.
  - **Modelo 2 (Moderno / Executivo ATS):** Cabeçalho limpo sem foto, títulos destacados, datas alinhadas à direita, experiências em tópicos (`•`) e habilidades/idiomas em colunas.
  - **Alternância de Idioma nos Títulos:** Opção de alternar os títulos do Modelo Moderno entre **Português (PT)** e **Inglês (EN)** com um clique.
- **Visualização Prévia Instantânea:** Modal com alternância rápida entre os modelos de PDF antes de imprimir ou salvar.
- **Persistência em PostgreSQL com Prisma ORM:**
  - Migrations SQL versionadas em `prisma/migrations/`.
  - Salvamento automático com histórico de versões recuperáveis.
  - Pronto para auto-deploy em nuvem (Neon, Supabase, Cloud SQL, RDS ou PostgreSQL próprio) apenas definindo `DATABASE_URL`.
- **Autenticação e Multi-usuário:**
  - Sem credenciais padrão fixas no código ou na interface.
  - Senhas protegidas com `scrypt` e sessões opacas armazenadas no banco (`__Host-session_token`, `HttpOnly`, `SameSite=strict`).
  - Bootstrap do administrador exclusivamente no servidor (via variáveis de ambiente no auto-deploy ou CLI local), sem expor rotas públicas de configuração inicial.

---

## 🚀 Como Executar Localmente

### Pré-requisitos
- [Node.js](https://nodejs.org/) (versão 20 ou superior).
- [Docker](https://www.docker.com/) (para subir o PostgreSQL 16 local com `docker compose`).

### Passo a passo

1. **Clone o repositório:**
   ```bash
   git clone <URL_DO_REPOSITORIO>
   cd resume-builder
   ```

2. **Configure o ambiente:**
   ```bash
   cp .env.example .env
   ```

3. **Suba o PostgreSQL local:**
   ```bash
   docker compose up -d
   ```

4. **Instale as dependências e aplique as migrations:**
   ```bash
   npm install
   npm run db:migrate
   ```

5. **Inicie o servidor de desenvolvimento:**
   ```bash
   npm run dev
   ```

6. **Execute os testes automatizados (contra PostgreSQL):**
   ```bash
   npm test
   ```

---

## 🔐 Configuração Inicial do Administrador (Auto-deploy)

O sistema **não cria credenciais padrão fixas** e **não expõe nenhuma rota pública de configuração inicial na internet**.

Para criar o primeiro administrador de forma segura em pipelines de **auto-deploy** ou em ambiente local:

1. **Automático via variáveis de ambiente (recomendado para auto-deploy / CI/CD):**
   Configure as variáveis secretas no provedor de deploy (nunca commite segredos no repositório):
   - `DATABASE_URL`: string de conexão PostgreSQL (com `sslmode=require` em produção).
   - `ADMIN_EMAIL`: e-mail da conta administradora.
   - `ADMIN_PASSWORD`: senha forte (mínimo de 12 caracteres, combinando letras com números ou símbolos).
   Na inicialização, o servidor cria a conta de forma idempotente usando lock transacional no PostgreSQL (e falha explicitamente caso a senha seja fraca ou previsível).
2. **Sem variáveis de ambiente de admin:**
   - A aplicação inicia sem nenhuma conta administrativa pré-criada; usuários comuns continuam podendo se cadastrar normalmente.
   - Para criar um administrador via CLI local:
     ```bash
     ADMIN_EMAIL="admin@exemplo.com" ADMIN_PASSWORD="SuaSenhaForte!123" npm run create-admin
     ```

---

## ☁️ Auto-deploy e Migrations em Produção

No pipeline de deploy (Cloud Run, Docker, PaaS ou CI/CD):

1. Defina `DATABASE_URL` apontando para seu PostgreSQL gerenciado (ex.: Neon, Supabase, Cloud SQL ou RDS).
2. Aplique migrations pendentes antes de subir a nova revisão:
   ```bash
   npm run db:migrate
   ```
3. Gere o build (`prisma generate && next build`):
   ```bash
   npm run build
   ```
4. Para backups em produção, utilize os snapshots automáticos do provedor PostgreSQL ou `pg_dump` / `pg_restore`.

---

## 🛠️ Tecnologias Utilizadas

- **Frontend:** [Next.js](https://nextjs.org/) (App Router), [React](https://react.dev/), [Tailwind CSS](https://tailwindcss.com/)
- **Ícones:** [Lucide React](https://lucide.dev/)
- **Gerenciamento de Estado:** [Zustand](https://github.com/pmndrs/zustand)
- **Banco de Dados & ORM:** [PostgreSQL 16](https://www.postgresql.org/) + [Prisma ORM](https://www.prisma.io/)

---

## 📂 Estrutura do Projeto

```
resume-builder/
├── docker-compose.yml     # PostgreSQL 16 para desenvolvimento local
├── .env.example           # Modelo de variáveis de ambiente
├── prisma/
│   ├── schema.prisma      # Modelagem relacional PostgreSQL
│   └── migrations/        # Migrations SQL versionadas
├── public/                # Imagens estáticas e foto padrão (photo-placeholder.jpg)
├── scripts/
│   └── create-admin.mjs   # CLI para bootstrap seguro de administrador
├── src/
│   ├── app/
│   │   ├── api/           # Rotas de autenticação, currículo e histórico
│   │   ├── globals.css    # Estilos globais e regras de impressão (@media print)
│   │   └── page.tsx       # Página principal do editor e prévia
│   ├── components/        # Componentes React de edição e modelos PDF
│   ├── lib/
│   │   ├── prisma.ts      # Singleton seguro do PrismaClient
│   │   └── db.ts          # Camada de dados PostgreSQL via Prisma
│   ├── store/
│   │   └── useResumeStore.ts    # Estado global e auto-sync
│   └── types/
│       └── resume.ts      # Tipos e interfaces TypeScript
└── tests/                 # Testes unitários e de integração (PostgreSQL)
```
