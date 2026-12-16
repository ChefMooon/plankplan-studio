import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { act, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { routeTree } from '../routeTree.gen';
import { createProject } from '../lib/planner/storage';
import { projectRepository } from '../lib/planner/repository.indexeddb';
import type { ProjectKey } from '../lib/planner/repository';
import { ThemeProvider } from '../components/theme-provider';

it('keeps the reload action available for Design conflicts', async () => {
  const project = createProject('Design conflict'); project.id = 'p';
  const get = vi.spyOn(projectRepository, 'get').mockResolvedValue({ ok: true, value: project, token: { localGeneration: 1 } });
  let notify!: (changed: ProjectKey[]) => void;
  const subscribe = vi.spyOn(projectRepository, 'subscribe').mockImplementation((_namespace, listener) => { notify = listener; return vi.fn(); });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/projects/p/design'] }) });
  try {
    await router.load();
    render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
    await waitFor(() => expect(get).toHaveBeenCalled());
    act(() => notify([{ namespaceId: 'local', projectId: 'p' }]));
    expect(await screen.findByRole('button', { name: 'Reload project' })).toBeInTheDocument();
  } finally { get.mockRestore(); subscribe.mockRestore(); }
});
