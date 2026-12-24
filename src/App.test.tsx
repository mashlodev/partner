import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HashRouter } from 'react-router';
import { beforeEach, expect, it } from 'vitest';
import { App } from './App';
import { ServicesProvider, createDemoServices } from './shell/services';
import { violations } from './test/axe';

beforeEach(() => {
  localStorage.clear();
  window.location.hash = '#/';
});

const open = () =>
  render(
    <ServicesProvider services={createDemoServices()}>
      <HashRouter>
        <App />
      </HashRouter>
    </ServicesProvider>,
  );

it('welcomes a new phone, then shows the sample member’s next throw', async () => {
  const { container } = open();
  expect(screen.getByRole('heading', { name: 'Partner' })).toBeInTheDocument();
  expect(await violations(container)).toEqual([]);

  await userEvent.click(screen.getByRole('button', { name: 'View as a member' }));
  expect(await screen.findByText('Due Mon 28 Dec · 5 days left')).toBeInTheDocument();
  expect(screen.getByText('Good evening')).toBeInTheDocument();
  expect(await violations(container)).toEqual([]);
});

it('goes Home from an address that doesn’t exist', () => {
  window.location.hash = '#/nowhere';
  open();
  expect(window.location.hash).toBe('#/');
});
