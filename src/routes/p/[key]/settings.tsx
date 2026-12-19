import { Title } from '@solidjs/meta';
import { useNavigate, type RouteDefinition, type RouteProps } from '@solidjs/router';
import { For, Show, createMemo } from 'solid-js';

import { useReport } from '../../../components/announcer';
import { useConfirm } from '../../../components/confirm';
import { CATEGORY_LABEL } from '../../../components/board/Board';
import { getProject, getSession } from '../../../lib/api';
import { manageProject } from '../../../lib/mutations';
import { CATEGORIES, LABEL_COLOURS, type ProjectDetail } from '../../../lib/types';

export const route = {
  preload: ({ params }) => {
    void getSession();
    void getProject(params.key!.toUpperCase());
  },
} satisfies RouteDefinition;

type Column = ProjectDetail['columns'][number];
type Label = ProjectDetail['labels'][number];

const text = (form: FormData, field: string) => String(form.get(field) ?? '').trim();
const slug = (s: string) => s.replace(/\W+/g, '-');
/** Focus lands here after a row is deleted, instead of being lost with the row. */
const focusHeading = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());

function CategorySelect(props: { id: string; value: string }) {
  return (
    <select class="field" id={props.id} name="category" value={props.value}>
      <For each={CATEGORIES}>
        {(c) => (
          <option value={c} selected={c === props.value}>
            {CATEGORY_LABEL[c]}
          </option>
        )}
      </For>
    </select>
  );
}

function ColourSelect(props: { id: string; value: string }) {
  return (
    <select class="field" id={props.id} name="colour" value={props.value}>
      <For each={LABEL_COLOURS}>{(c) => <option selected={c === props.value}>{c}</option>}</For>
    </select>
  );
}

function Details(props: { project: ProjectDetail }) {
  const report = useReport();
  const save = (e: SubmitEvent) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget as HTMLFormElement);
    void report(
      manageProject({
        action: 'update_project',
        project: props.project.key,
        name: text(form, 'name'),
        description: String(form.get('description') ?? ''),
      }),
      'Project details saved.',
    );
  };
  return (
    <section class="mt-8">
      <h2 class="text-lg font-semibold">Details</h2>
      <form class="mt-3 flex flex-col gap-3" onSubmit={save}>
        <div>
          <label class="label" for="ps-name">
            Name
          </label>
          <input class="field" id="ps-name" name="name" required maxlength="80" value={props.project.name} />
        </div>
        <div>
          <label class="label" for="ps-desc">
            Description (Markdown)
          </label>
          <textarea class="field" id="ps-desc" name="description" rows="4" value={props.project.description} />
        </div>
        <div>
          <button class="btn btn-primary" type="submit">
            Save details
          </button>
        </div>
      </form>
    </section>
  );
}

function ColumnRow(props: { project: string; column: Column; position: number; count: number }) {
  const report = useReport();
  const confirm = useConfirm();
  const id = () => `col-${props.position}`;
  const save = async (e: SubmitEvent) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget as HTMLFormElement);
    const wip = text(form, 'wip_limit');
    const name = text(form, 'name');
    const position = Number(form.get('position'));
    const saved = await report(
      manageProject({
        action: 'update_column',
        project: props.project,
        column: props.column.name,
        name,
        category: text(form, 'category'),
        wip_limit: wip === '' ? null : Number(wip),
        position,
      }),
      `Column ${name} saved.`,
    );
    // Rows keep their place in the list and the columns move through them, so after a move this
    // row shows another column. Follow the moved column to its new row.
    if (saved && position !== props.position) document.getElementById(`col-${position}-save`)?.focus();
  };
  const remove = async () => {
    const sure = await confirm({
      title: `Delete the column ${props.column.name}?`,
      consequence: 'It is removed from the board. A column that still has tasks is not deleted.',
      action: 'Delete column',
    });
    if (!sure) return;
    if (
      await report(
        manageProject({ action: 'remove_column', project: props.project, column: props.column.name }),
        `Column ${props.column.name} deleted.`,
      )
    ) {
      focusHeading('ps-columns');
    }
  };
  return (
    <li>
      <form onSubmit={save}>
        {/* The legend names the row, so the fields don't repeat the column's name. */}
        <fieldset class="flex flex-wrap items-end gap-2">
          <legend class="mb-1 font-medium">
            {`${props.column.name} `}
            <span class="text-sm font-normal text-muted">
              ({props.column.task_count} {props.column.task_count === 1 ? 'task' : 'tasks'})
            </span>
          </legend>
          <div class="min-w-32 flex-1">
            <label class="label" for={`${id()}-name`}>
              Name
            </label>
            <input class="field" id={`${id()}-name`} name="name" required maxlength="40" value={props.column.name} />
          </div>
          <div>
            <label class="label" for={`${id()}-category`}>
              Category
            </label>
            <CategorySelect id={`${id()}-category`} value={props.column.category} />
          </div>
          <div class="w-24">
            <label class="label" for={`${id()}-wip`}>
              WIP limit
            </label>
            <input class="field" id={`${id()}-wip`} name="wip_limit" type="number" min="1" max="999" value={props.column.wip_limit ?? ''} />
          </div>
          <div>
            <label class="label" for={`${id()}-position`}>
              Position
            </label>
            {/* `value` keeps the select in step when another row's move shifts this one. */}
            <select class="field" id={`${id()}-position`} name="position" value={String(props.position)}>
              <For each={Array.from({ length: props.count }, (_, i) => i + 1)}>
                {(n) => <option selected={n === props.position}>{n}</option>}
              </For>
            </select>
          </div>
          <button class="btn" type="submit" id={`${id()}-save`}>
            Save
          </button>
          <button class="btn btn-danger" type="button" onClick={remove}>
            Delete
          </button>
        </fieldset>
      </form>
    </li>
  );
}

function Columns(props: { project: ProjectDetail }) {
  const report = useReport();
  const add = async (e: SubmitEvent) => {
    e.preventDefault();
    const formEl = e.currentTarget as HTMLFormElement;
    const form = new FormData(formEl);
    const wip = text(form, 'wip_limit');
    const name = text(form, 'name');
    const ok = await report(
      manageProject({
        action: 'add_column',
        project: props.project.key,
        name,
        category: text(form, 'category'),
        ...(wip === '' ? {} : { wip_limit: Number(wip) }),
      }),
      `Column ${name} added at the end.`,
    );
    if (ok) formEl.reset();
  };
  return (
    <section class="mt-10">
      <h2 id="ps-columns" tabindex="-1" class="text-lg font-semibold">
        Columns
      </h2>
      <p class="mt-1 text-sm text-muted">
        Position 1 is the leftmost column. A board always needs a Ready, an Active and a Done column, and only an empty column can be
        deleted. Leave the WIP limit empty for no limit.
      </p>
      <ol class="mt-3 flex flex-col gap-5">
        <For each={props.project.columns} keyed={false}>
          {(column, i) => <ColumnRow project={props.project.key} column={column()} position={i + 1} count={props.project.columns.length} />}
        </For>
      </ol>
      <form class="mt-6" onSubmit={add}>
        <h3 class="font-semibold">New column</h3>
        <div class="mt-2 flex flex-wrap items-end gap-2">
          <div class="min-w-32 flex-1">
            <label class="label" for="new-col-name">
              Name
            </label>
            <input class="field" id="new-col-name" name="name" required maxlength="40" />
          </div>
          <div>
            <label class="label" for="new-col-category">
              Category
            </label>
            <CategorySelect id="new-col-category" value="active" />
          </div>
          <div class="w-24">
            <label class="label" for="new-col-wip">
              WIP limit
            </label>
            <input class="field" id="new-col-wip" name="wip_limit" type="number" min="1" max="999" />
          </div>
          <button class="btn btn-primary" type="submit">
            Add column
          </button>
        </div>
      </form>
    </section>
  );
}

function LabelRow(props: { project: string; label: Label }) {
  const report = useReport();
  const confirm = useConfirm();
  const id = () => `label-${slug(props.label.name)}`;
  const save = (e: SubmitEvent) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget as HTMLFormElement);
    const name = text(form, 'name');
    void report(
      manageProject({ action: 'update_label', project: props.project, label: props.label.name, name, colour: text(form, 'colour') }),
      `Label ${name} saved.`,
    );
  };
  const remove = async () => {
    const sure = await confirm({
      title: `Delete the label ${props.label.name}?`,
      consequence: 'It is removed from every task that has it. This cannot be undone.',
      action: 'Delete label',
    });
    if (!sure) return;
    if (
      await report(
        manageProject({ action: 'remove_label', project: props.project, label: props.label.name }),
        `Label ${props.label.name} deleted.`,
      )
    ) {
      focusHeading('ps-labels');
    }
  };
  return (
    <li>
      <form onSubmit={save}>
        <fieldset class="flex flex-wrap items-end gap-2">
          <legend class="mb-1">
            <span class="chip" data-colour={props.label.colour}>
              {props.label.name}
            </span>
          </legend>
          <div class="min-w-32 flex-1">
            <label class="label" for={`${id()}-name`}>
              Name
            </label>
            <input class="field" id={`${id()}-name`} name="name" required maxlength="40" value={props.label.name} />
          </div>
          <div>
            <label class="label" for={`${id()}-colour`}>
              Colour
            </label>
            <ColourSelect id={`${id()}-colour`} value={props.label.colour} />
          </div>
          <button class="btn" type="submit">
            Save
          </button>
          <button class="btn btn-danger" type="button" onClick={remove}>
            Delete
          </button>
        </fieldset>
      </form>
    </li>
  );
}

function Labels(props: { project: ProjectDetail }) {
  const report = useReport();
  const add = async (e: SubmitEvent) => {
    e.preventDefault();
    const formEl = e.currentTarget as HTMLFormElement;
    const form = new FormData(formEl);
    const name = text(form, 'name');
    if (
      await report(
        manageProject({ action: 'add_label', project: props.project.key, name, colour: text(form, 'colour') }),
        `Label ${name} added.`,
      )
    ) {
      formEl.reset();
    }
  };
  return (
    <section class="mt-10">
      <h2 id="ps-labels" tabindex="-1" class="text-lg font-semibold">
        Labels
      </h2>
      <Show when={props.project.labels.length} fallback={<p class="mt-3 text-sm text-muted">This project has no labels yet.</p>}>
        <ul class="mt-3 flex flex-col gap-5">
          <For each={props.project.labels} keyed={false}>
            {(label) => <LabelRow project={props.project.key} label={label()} />}
          </For>
        </ul>
      </Show>
      <form class="mt-6" onSubmit={add}>
        <h3 class="font-semibold">New label</h3>
        <div class="mt-2 flex flex-wrap items-end gap-2">
          <div class="min-w-32 flex-1">
            <label class="label" for="new-label-name">
              Name
            </label>
            <input class="field" id="new-label-name" name="name" required maxlength="40" />
          </div>
          <div>
            <label class="label" for="new-label-colour">
              Colour
            </label>
            <ColourSelect id="new-label-colour" value="grey" />
          </div>
          <button class="btn btn-primary" type="submit">
            Add label
          </button>
        </div>
      </form>
    </section>
  );
}

function Archive(props: { project: ProjectDetail }) {
  const report = useReport();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const archive = async () => {
    const sure = await confirm({
      title: `Archive ${props.project.name}?`,
      consequence: 'It disappears from every list until a manager or admin restores it from the Projects page. Nothing is deleted.',
      action: 'Archive project',
    });
    if (!sure) return;
    if (await report(manageProject({ action: 'archive_project', project: props.project.key }), `Project ${props.project.name} archived.`)) {
      navigate('/');
    }
  };
  return (
    <section class="mt-10">
      <h2 class="text-lg font-semibold">Archive project</h2>
      <p class="mt-1 text-sm text-muted">
        Nothing is deleted, but the project leaves every list. A manager or admin can restore it from the Projects page.
      </p>
      <button class="btn btn-danger mt-3" type="button" onClick={archive}>
        Archive project
      </button>
    </section>
  );
}

export default function ProjectSettings(props: RouteProps<'/p/:key/settings'>) {
  const key = () => props.params.key.toUpperCase();
  const result = createMemo(() => getProject(key()));
  const project = () => {
    const r = result();
    return r?.ok ? r.data : null;
  };
  return (
    <main id="main" class="mx-auto w-full max-w-3xl p-6">
      <Show
        when={project()}
        fallback={
          <Show when={result()}>
            <Title>Project not found - Toralane</Title>
            <h1 class="text-xl font-semibold">Project not found</h1>
            <p class="mt-2 text-muted">This project doesn't exist, or you don't have access to it.</p>
          </Show>
        }
      >
        {(p) => (
          <>
            <Title>{`${p().name} settings - Toralane`}</Title>
            <h1 class="text-2xl font-semibold">{p().name} settings</h1>
            <p class="mt-1">
              <a class="text-accent underline" href={`/p/${p().key}`}>
                Back to the board
              </a>
            </p>
            <Show
              when={p().access === 'manage'}
              fallback={<p class="mt-6 text-muted">Only managers and admins can change a project's settings. Ask one of them.</p>}
            >
              <Details project={p()} />
              <Columns project={p()} />
              <Labels project={p()} />
              <Archive project={p()} />
            </Show>
          </>
        )}
      </Show>
    </main>
  );
}
