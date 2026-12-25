# Plan

As of 25 December 2026. This is the owner plan for row EE-22b of the
[estate evolution plan](https://github.com/bayleafwalker/agentops/blob/main/docs/plans/agentops/2026-10-17-estate-evolution-plan.md): a nontechnical
person completes an edit and export, processing stays local and private, and the editor stays
accessible and compatible with the files it saved before.

## Where it stands

- v0.12.0 was released on 22 December. CI passes on main.
- Main is ahead of that release: it handles unanswered saves, renames and deletes better. Windows
  users get this with the next release.
- `REQUIREMENTS.md` separates the local default from the hosted mode.
- A scripted browser walkthrough (`tests/e2e/walkthrough.mjs`) covers editing and export with a
  sample CV. That is a source test. No nontechnical person has been observed using the editor.

## Next step

Release main, then ask one nontechnical person, with their consent, to edit and export a CV on
their own computer, following only `START-HERE.md`. Record where they stopped or needed help. Do
not record any CV content here.

It is done when that person has exported a PDF without help, or when each place they got stuck is
an issue in this repository.
