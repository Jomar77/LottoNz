// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { DataFreshnessNote } from './DataFreshnessNote';

afterEach(cleanup);

describe('DataFreshnessNote', () => {
  it('shows the date without a warning when fresh', () => {
    render(<DataFreshnessNote latestDate="2026-06-25" now={new Date('2026-07-04T00:00:00Z')} />);
    expect(screen.getByText(/data updated: 25 Jun 2026/i)).toBeInTheDocument();
    expect(screen.queryByText(/out of date/i)).not.toBeInTheDocument();
  });

  it('shows a warning message when the data is stale', () => {
    render(<DataFreshnessNote latestDate="2026-05-09" now={new Date('2026-07-04T00:00:00Z')} />);
    expect(screen.getByText(/data updated: 9 May 2026/i)).toBeInTheDocument();
    expect(screen.getByText(/out of date/i)).toBeInTheDocument();
  });
});
