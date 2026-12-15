import { get } from 'idb-keyval';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Wrench } from 'lucide-react';

// Si algo revienta, nunca se pierden los datos: se puede descargar el backup y recargar.
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null; downloadError: string }> {
  state = { error: null as Error | null, downloadError: '' };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Workstation error', error, info.componentStack);
  }

  private async downloadBackup() {
    this.setState({ downloadError: '' });
    try {
      const data = await get('data');
      if (data === undefined) {
        this.setState({ downloadError: 'No hay una copia de datos disponible en el almacenamiento local.' });
        return;
      }
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      try {
        const a = document.createElement('a');
        a.href = url;
        a.download = `workstation-rescate-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 0);
      }
    } catch {
      this.setState({ downloadError: 'No se pudo descargar la copia. Puedes volver a intentarlo o recargar la app.' });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <section className="center" style={{ padding: 24, textAlign: 'center' }}>
        <div>
          <Wrench size={48} className="big-emoji" />
          <h1>Algo ha fallado</h1>
          <p className="muted">Intenta descargar una copia de tus datos o recarga la app para volver a abrirla.</p>
          <pre className="small muted" style={{ whiteSpace: 'pre-wrap' }}>
            {this.state.error.message}
          </pre>
          <button className="primary full" onClick={() => this.downloadBackup()}>
            Descargar mis datos (JSON)
          </button>
          {this.state.downloadError && <p role="alert">{this.state.downloadError}</p>}
          <button className="ghost full" onClick={() => location.reload()}>
            Recargar
          </button>
        </div>
      </section>
    );
  }
}
