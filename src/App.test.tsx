import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { App } from './App';

it('shows the placeholder page with no accessibility violations', async () => {
  const { container } = render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  );
  expect(screen.getByRole('heading', { name: 'Hello' })).toBeInTheDocument();
  // jsdom can't measure colour contrast; the Playwright axe run covers it.
  const results = await axe(container, { rules: { 'color-contrast': { enabled: false } } });
  expect(results.violations).toEqual([]);
});
