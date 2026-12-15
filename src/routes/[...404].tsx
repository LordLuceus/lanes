import { Title } from '@solidjs/meta';
import type { RouteDefinition } from '@solidjs/router';
import { httpStatus } from '@solidjs/web';

export const route = {
  preload: () => httpStatus(404),
} satisfies RouteDefinition;

export default function NotFound() {
  return (
    <main id="main" class="p-6">
      <Title>Not found - Toralane</Title>
      <h1 class="text-xl font-semibold">Page not found</h1>
      <p class="mt-2">
        <a class="text-accent underline" href="/">
          Back to projects
        </a>
      </p>
    </main>
  );
}
