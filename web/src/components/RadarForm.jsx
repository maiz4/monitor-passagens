import { useState } from 'react';

export function RadarForm({ cityOptions, onAddTarget }) {
  const [origin, setOrigin] = useState('Recife');
  const [destination, setDestination] = useState('João Pessoa');
  const [date, setDate] = useState('2027-01-30');
  const [feedback, setFeedback] = useState('');

  function handleSubmit(event) {
    event.preventDefault();
    const cleanOrigin = origin.trim();
    const cleanDestination = destination.trim();
    if (!cleanOrigin || !cleanDestination || !date) {
      setFeedback('Preencha origem, destino e data para salvar no radar.');
      return;
    }
    if (cleanOrigin.toLowerCase() === cleanDestination.toLowerCase()) {
      setFeedback('Origem e destino precisam ser diferentes.');
      return;
    }

    const added = onAddTarget({
      origin: cleanOrigin,
      destination: cleanDestination,
      date
    });

    if (added) {
      setFeedback('Data adicionada em Datas no Radar.');
    } else {
      setFeedback('Esse trecho e data já estão no radar.');
    }
  }

  return (
    <section className="panel" aria-labelledby="radar-form-title">
      <div className="panel-header">
        <h2 id="radar-form-title" className="panel-title">
          Adicionar em Datas no Radar
        </h2>
      </div>

      <form className="radar-form" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="radar-origin">Origem</label>
          <input
            id="radar-origin"
            list="cities-datalist"
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
            placeholder="Ex.: Recife"
            required
          />
        </div>

        <div className="field">
          <label htmlFor="radar-destination">Destino</label>
          <input
            id="radar-destination"
            list="cities-datalist"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="Ex.: João Pessoa"
            required
          />
        </div>

        <div className="field">
          <label htmlFor="radar-date">Data alvo</label>
          <input
            id="radar-date"
            type="date"
            className="mono"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </div>

        <button type="submit" className="btn btn-primary">
          Salvar no radar
        </button>
      </form>

      <datalist id="cities-datalist">
        {cityOptions.map((city) => (
          <option key={city} value={city} />
        ))}
      </datalist>

      {feedback && <p className="toast-inline">{feedback}</p>}
    </section>
  );
}
