import { Component, lazy, Suspense, type FunctionComponent } from 'react';

class ComponentImportError extends Error {}

/** Share successful imports across mounts. Keep a failed field local to its form. */
export function lazyComponent<P extends object>(
  load: () => Promise<FunctionComponent<P>>,
  Pending: FunctionComponent,
  Failure: FunctionComponent<{ retry: () => void }>,
) {
  async function loadComponent(): Promise<{ default: FunctionComponent<P> }> {
    try {
      return { default: await load() };
    } catch (cause) {
      // React.lazy caches a rejected promise. The retry button and the next
      // visit both need a new lazy object; successful imports stay cached.
      Loaded = lazy(loadComponent);
      throw new ComponentImportError('Component import failed', { cause });
    }
  }

  let Loaded = lazy(loadComponent);
  return class DeferredComponent extends Component<P, { failed: boolean; active: typeof Loaded }> {
    state = { failed: false, active: Loaded };
    static getDerivedStateFromError(error: unknown) {
      if (!(error instanceof ComponentImportError)) throw error;
      return { failed: true };
    }
    render() {
      if (this.state.failed)
        return <Failure retry={() => this.setState({ failed: false, active: Loaded })} />;
      const Current = this.state.active;
      return (
        <Suspense fallback={<Pending />}>
          <Current {...this.props} />
        </Suspense>
      );
    }
  };
}
