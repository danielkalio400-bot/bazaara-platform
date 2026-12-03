import { appConnections, BAZAARA_APP_CONNECTIONS, BAZAARA_CONNECTION_NAMES, type ConnectedBazaaraApp } from '../../contracts/src/app-connections';

export default function AppConnections({ catalogue }: { catalogue: readonly { id: string; name: string }[] }) {
  const ids = catalogue.map(app => app.id);
  return <section className="panel">
    <h2>App connections</h2>
    {Object.keys(BAZAARA_APP_CONNECTIONS).map(value => {
      const id = value as ConnectedBazaaraApp;
      return <details key={id}>
        <summary>{BAZAARA_CONNECTION_NAMES[id]}</summary>
        <ul>{appConnections(id, ids).map(target => <li key={target}>
          {BAZAARA_CONNECTION_NAMES[target as ConnectedBazaaraApp] ?? catalogue.find(app => app.id === target)?.name ?? target}
        </li>)}</ul>
      </details>;
    })}
  </section>;
}
