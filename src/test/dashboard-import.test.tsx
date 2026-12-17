import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { routeTree } from '../routeTree.gen';
import { createProject } from '../lib/planner/storage';
import { projectRepository } from '../lib/planner/repository.indexeddb';
import { ThemeProvider } from '../components/theme-provider';

afterEach(() => vi.restoreAllMocks());

it('reports an invalid dimension path without importing, then imports a valid file', async () => {
  vi.spyOn(projectRepository, 'list').mockResolvedValue({ ok: true, summaries: [], issues: [] });
  vi.spyOn(projectRepository, 'subscribe').mockReturnValue(vi.fn());
  const create = vi.spyOn(projectRepository, 'create').mockImplementation(async (_namespace, project) => ({ ok: true, value: project, token: { localGeneration: 1 } }));
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/'] }) });
  await router.load();
  render(<ThemeProvider><RouterProvider router={router}/></ThemeProvider>);
  const input = await screen.findByLabelText('Import project');
  const project = createProject('Imported');
  project.materials = [{ id: 'm', name: 'Oak', type: 'linear', stocks: [{ id: 's', name: 'Board', length: { um: 1000 }, widthUm: 0, ownedQuantity: 0 }] }];
  const user = userEvent.setup();
  await user.upload(input, new File([JSON.stringify(project)], 'invalid.json', { type: 'application/json' }));
  await screen.findByText(/\$\.materials\[0\]\.stocks\[0\]\.widthUm/);
  expect(create).not.toHaveBeenCalled();
  project.materials[0].stocks[0].widthUm = 100;
  await user.upload(input, new File([JSON.stringify(project)], 'valid.json', { type: 'application/json' }));
  await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  expect(await screen.findByText('Project imported as a new copy.')).toBeInTheDocument();
});
