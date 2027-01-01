// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { ManualCheck } from './ManualCheck';

afterEach(cleanup);

const DRAWS = [{ date: '2026-12-02', numbers: [2, 5, 29, 30, 38, 40], powerball: 2 }];

describe('ManualCheck', () => {
  it.each([
    ['40 38 30 29 5 2', /found in the dataset on 2 Dec 2026/],
    ['1 2 3 4 5 6', /no exact duplicate/i],
    ['2 5 29 30 38 40 x', /exactly 6 whole numbers/],
    ['2 5 29 30 38 4o', /exactly 6 whole numbers/],
    ['2.5 5 29 30 38 40', /exactly 6 whole numbers/],
    ['1e1 5 29 30 38 40', /exactly 6 whole numbers/],
    ['0 5 29 30 38 40', /between 1 and 40/],
  ])('pressing Enter on "%s" announces the result', async (typed, message) => {
    render(<ManualCheck data={DRAWS} loading={false} />);
    await userEvent.type(screen.getByLabelText(/six numbers/i), `${typed}{Enter}`);
    expect(screen.getByRole('status')).toHaveTextContent(message);
  });
});
