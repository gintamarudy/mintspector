# MintSpector — Freemint Safety Scanner (Kiroween 2026)

> Paste a BSC contract address or a project URL → risk verdict
> (SAFE / CAUTION / DANGER) + on-chain evidence, in seconds.
> Category: **Frankenstein**. Built with Kiro (spec-driven, `kiro-cli`).

## Status

- Registrasi Devpost: DONE (27 Nov 2026, solo, akun gintamarudy)
- Kiro CLI: terinstal di VM (`kiro-cli 3.6.2`), login: lihat BUILD.md
- Kredit 4.000: user isi form malam 27 Nov (lihat GROUNDWORK.md §2)
- Konsep: **A MintSpector — DIPILIH user 27 Nov 20:23**
- Spec MVP: `.kiro/specs/mintspector-mvp/` (requirements/design/tasks)
- Repo GitHub publik: lihat BUILD.md
- Live URL: lihat BUILD.md

## Run locally

Open `index.html` in a browser (no build step, no server needed).
For the scoring tests: `node --test tests/`.

## Struktur

```
.kiro/
  steering/   # product.md, tech.md, structure.md — aturan kerja Kiro
  specs/      # mintspector-mvp: requirements.md, design.md, tasks.md
  hooks/      # hooks.json — otomasi workflow
  agents/     # custom agent definitions
  settings/   # mcp.json — MCP servers (EVM-RPC)
js/           # app + RPC client + checks + scoring
tests/        # node:test — unit + property-based tests
```

## Aturan build (wajib)

1. Implementasi HARUS lewat `kiro-cli` (spec-driven) — bukan agent lain.
   "Insufficient use of Kiro will result in disqualification."
2. `/.kiro` di root, JANGAN masuk `.gitignore`.
3. Repo publik GitHub + lisensi open-source (MIT).
4. Bahasa Inggris untuk semua materi submit (deskripsi, video, README).
5. Deadline submit: Sabtu 5 Des 2026 05:00 WIB (Jum 4 Des 14:00 PT).
