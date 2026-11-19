# Contributing

How we work in this repository. The goal is that nobody's work is lost or
overwritten, and every change is seen by at least one other person before it
reaches `main`.

## Workflow

```
main
  |
  v
individual feature branch
  |
  v
focused commits
  |
  v
push branch
  |
  v
pull request
  |
  v
team review
  |
  v
merge into main
```

Do not normally work directly on `main`. Treat `main` as the branch that should
always be in a working state.

## Step by step

### 1. Start from an up-to-date main

```bash
git checkout main
git pull
```

### 2. Create a branch

```bash
git checkout -b yourname/sprint1-feature-name
```

Branch naming: `yourname/sprint-or-scope-short-description`.

Examples:

```
rukvith/sprint1-frontend
teammate-name/sprint1-feature-name
```

Use your own prefix consistently so it is clear who owns a branch.

### 3. Make focused commits

One commit should do one thing. A reviewer should be able to read the commit
message and know what changed without reading the diff.

Message format:

```
type: short summary in the imperative mood
```

Types we use:

| Type | Use for |
| --- | --- |
| `feat` | New functionality |
| `fix` | Bug fixes |
| `docs` | Documentation only |
| `chore` | Tooling, configuration, project structure |
| `test` | Adding or changing tests |
| `refactor` | Restructuring without changing behavior |

Prefer several small commits over one large one. It makes review easier and
makes each person's contribution visible in the history.

### 4. Push your branch

```bash
git push -u origin yourname/sprint1-feature-name
```

### 5. Open a pull request

Open the PR against `main`. In the description, explain what changed and why,
and call out anything that is a placeholder or not yet working. Do not describe
unfinished work as complete.

### 6. Request a review

Request at least one teammate. If your change affects someone else's area, ask
that person specifically.

### 7. Merge only after review

Wait for approval before merging. If you are reviewing, actually pull the
branch and check that it runs rather than only reading the diff.

## Ground rules

- Do not force push to `main`.
- Do not delete or overwrite a teammate's files. If two people need the same
  file, talk to each other first.
- Never commit passwords, API keys, tokens, or credentials. Use a local `.env`
  file, which is ignored by [.gitignore](.gitignore), and document the variable
  names in `.env.example`.
- Do not commit dependency directories or build output. If you generate
  something that should not be tracked, add it to `.gitignore` in the same
  commit.

## Technology decisions

The repository currently contains **React + Vite** frontend code, an
**Express + TypeScript** backend scaffold, and **Supabase PostgreSQL** database
integration. See the root [README](README.md) and the READMEs in those
folders for what has actually been implemented, deployed, or still requires
verification. Do not replace shared technologies or add major dependencies
without first discussing the change with the team. Record agreed changes in
the root README rather than only in chat.

## Keeping your branch current

If `main` moves while you are working:

```bash
git checkout main
git pull
git checkout yourname/your-branch
git merge main
```

Resolve any conflicts locally, then push.
