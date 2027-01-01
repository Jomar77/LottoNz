// @vitest-environment jsdom
import { it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { PrivacyModal } from './PrivacyModal';

it('says that questions and Strategies tickets go to the server, and that requests are logged', () => {
  const { container } = render(<PrivacyModal onClose={() => {}} />);
  expect(screen.getByText(/when you ask a question, it goes to our own server/i)).toBeInTheDocument();
  expect(screen.getByText(/logs each request with its IP address/i)).toBeInTheDocument();
  expect(screen.getByText(/strategies tickets also come from our server/i)).toBeInTheDocument();
  expect(container).not.toHaveTextContent(/no personal data|runs entirely in your browser/i);
});
