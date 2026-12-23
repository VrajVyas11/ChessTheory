import { Component, type ReactNode } from 'react';
import { Button, Empty } from '@/ui';

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <Empty title="This screen stopped working" action={<Button variant="primary" onClick={() => location.assign('/')}>Reload the app</Button>}>
        Your repertoire and progress are saved. Details: {this.state.error.message}
      </Empty>
    );
  }
}
