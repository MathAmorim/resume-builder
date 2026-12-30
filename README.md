# 📄 Resume Builder

Aplicação web completa e moderna para criação, edição e exportação de currículos profissionais, construída com **Next.js**, **React**, **Tailwind CSS**, **Zustand** e banco de dados local **SQLite**.

---

## ✨ Funcionalidades

- **Edição Interativa em Tempo Real:** Painéis organizados para dados pessoais, objetivos, resumo, escolaridade, cursos, experiências profissionais, idiomas e habilidades técnicas.
- **2 Modelos de Exportação para PDF:**
  - **Modelo 1 (Clássico / Foto):** Layout tradicional com foto de perfil circular, duas colunas para dados pessoais/objetivos e distribuição harmoniosa sem espaços vazios.
  - **Modelo 2 (Moderno / Executivo ATS):** Cabeçalho limpo sem foto, títulos destacados em azul royal, datas alinhadas à direita, experiências estruturadas em tópicos com marcadores (`•`) e habilidades/idiomas em colunas.
  - **Alternância de Idioma nos Títulos:** Opção de alternar os títulos do Modelo Moderno entre **Português (PT)** e **Inglês (EN)** com um clique.
- **Visualização Prévia Instantânea:** Modal com alternância rápida entre os modelos de PDF antes de imprimir ou salvar.
- **Persistência em Banco Local SQLite:**
  - Armazenamento em `data/resume.db` via `better-sqlite3`.
  - Salvamento automático de alterações em segundo plano.
- **Autenticação e Multi-usuário:**
  - Sem credenciais padrão fixas no código ou na interface.
  - Bootstrap do administrador exclusivamente no servidor (via variáveis de ambiente no auto-deploy ou CLI local), sem expor rotas públicas de configuração inicial.
  - Criação de novas contas com currículo em branco para preenchimento.
- **Privacidade e Proteção para o Git:**
  - Código-fonte 100% limpo, sem nenhum dado pessoal hardcoded.
  - `.gitignore` configurado para ignorar bancos de dados (`*.db`, `*.sqlite*`, `database.json`) e arquivos de dados locais.
  - Foto padrão com fallback automático para `/photo-placeholder.jpg`.

---

## 🚀 Como Executar

### Opção 1: Via Windows (`start.bat` - Recomendado)

Se você estiver no Windows, basta dar um **duplo clique** no arquivo:
```
start.bat
```
> O script verifica se o Node.js está presente, instala automaticamente todas as dependências (`npm install`) caso seja a primeira vez que você roda o projeto após um clone, inicia o servidor e abre o navegador em `http://localhost:3000`.

---

### Opção 2: Manualmente via Terminal

#### Pré-requisitos
- [Node.js](https://nodejs.org/) (versão 18 ou superior instalada).

#### Passo a passo

1. **Clone o repositório:**
   ```bash
   git clone <URL_DO_REPOSITORIO>
   cd resume-builder
   ```

2. **Instale as dependências:**
   ```bash
   npm install
   ```

3. **Inicie o servidor de desenvolvimento:**
   ```bash
   npm run dev
   ```

4. **Acesse no navegador:**
   Abra [http://localhost:3000](http://localhost:3000).

5. **Execute os testes automatizados (isolados em banco temporário):**
   ```bash
   npm test
   ```

---

## 🔐 Configuração Inicial do Administrador (Auto-deploy)

O sistema **não cria credenciais padrão fixas** e **não expõe nenhuma rota pública de configuração inicial na internet**.

Para criar o primeiro administrador de forma segura em pipelines de **auto-deploy** ou em ambiente local:

1. **Automático via variáveis de ambiente (recomendado para auto-deploy / CI/CD):**
   Configure as variáveis secretas no provedor de deploy (nunca commite segredos no repositório):
   - `ADMIN_EMAIL`: e-mail da conta administradora.
   - `ADMIN_PASSWORD`: senha forte (mínimo de 12 caracteres, combinando letras com números ou símbolos).
   Na inicialização, o servidor cria a conta de forma idempotente (e falha explicitamente caso a senha seja fraca ou previsível).
2. **Sem variáveis de ambiente:**
   - A aplicação inicia sem nenhuma conta administrativa pré-criada; usuários comuns continuam podendo se cadastrar normalmente.
   - Se precisar criar um administrador localmente via terminal/CLI (sem abrir rota HTTP), execute:
     ```bash
     ADMIN_EMAIL="admin@exemplo.com" ADMIN_PASSWORD="SuaSenhaForte!123" npm run create-admin
     ```
- **Novo Usuário:**
  - Clique em **"Cadastre-se"** na tela de login para criar uma conta com currículo em branco.

---

## 💾 Persistência, Produção e Backup do SQLite

O banco SQLite é salvo por padrão em `data/resume.db` (ou no caminho definido por `RESUME_DB_PATH`) com `journal_mode=WAL`.

- **Requisitos de produção para SQLite local:**
  - **Instância única:** SQLite em arquivo local suporta apenas **1 instância ativa** por arquivo de banco (múltiplas instâncias concorrentes não são suportadas; para escala horizontal, migre para banco gerenciado como Cloud SQL ou Firestore).
  - **Volume persistente:** em servidores VM/Docker, monte um volume persistente e aponte `RESUME_DB_PATH` para ele. Em ambientes serverless de disco efêmero (como Cloud Run sem volume persistente), o servidor emite um aviso explícito no log porque os dados são perdidos em reinícios ou novos deploys.
- **Backup consistente (compatível com WAL):**
  ```bash
  npm run db:backup -- ./data/backups/resume-backup.db
  ```
  Usa a API online nativa do SQLite (`backup()`) e grava o arquivo com permissão restrita (`0600`).
- **Restauração verificada:**
  ```bash
  # Pare o servidor antes de restaurar
  npm run db:restore -- ./data/backups/resume-backup.db
  ```
  Valida `PRAGMA integrity_check`, limpa arquivos `-wal`/`-shm` antigos e substitui o banco de forma atômica.

---

## 🛠️ Tecnologias Utilizadas

- **Frontend:** [Next.js](https://nextjs.org/) (App Router), [React](https://react.dev/), [Tailwind CSS](https://tailwindcss.com/)
- **Ícones:** [Lucide React](https://lucide.dev/)
- **Gerenciamento de Estado:** [Zustand](https://github.com/pmndrs/zustand)
- **Banco de Dados Local:** [SQLite](https://www.sqlite.org/) via [`better-sqlite3`](https://github.com/WiseLibs/better-sqlite3)

---

## 📂 Estrutura do Projeto

```
resume-builder/
├── data/                  # Banco SQLite local (ignorado pelo Git)
│   └── resume.db
├── public/                # Imagens estáticas e foto padrão (photo-placeholder.jpg)
├── src/
│   ├── app/
│   │   ├── api/           # Rotas de autenticação e CRUD do currículo
│   │   ├── globals.css    # Estilos globais e regras de impressão (@media print)
│   │   └── page.tsx       # Página principal do editor e prévia
│   ├── components/
│   │   ├── AuthScreen.tsx       # Tela de login e cadastro
│   │   ├── EditModal.tsx        # Modais de edição de cada seção
│   │   ├── ResumePDF.tsx        # Renderizador e despachante dos modelos de PDF
│   │   └── ResumeModernPDF.tsx  # Modelo 2 (Moderno / Executivo ATS)
│   ├── lib/
│   │   └── db.ts          # Camada de dados SQLite (better-sqlite3)
│   ├── store/
│   │   └── useResumeStore.ts    # Estado global e auto-sync
│   └── types/
│       └── resume.ts      # Tipos e interfaces TypeScript
├── start.bat              # Inicializador automático para Windows
└── README.md              # Documentação do projeto
```
