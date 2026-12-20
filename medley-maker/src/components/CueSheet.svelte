<script lang="ts">
  // The printed cue sheet for the open mix. Hidden on screen; the print stylesheet shows only this.
  import { current, currentMix } from '../lib/store.svelte';
  import { planMix } from '../lib/plan';
  import { buildCueSheet } from '../lib/cuesheet';

  const sheet = $derived.by(() => {
    const p = current(), m = currentMix();
    return p && m ? buildCueSheet(m, planMix(m, p.songs), p.name) : null;
  });
  const printed = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
</script>

{#if sheet}
  <section class="print-only cue-sheet" aria-hidden="true">
    <header>
      <h1>{sheet.title}</h1>
      <p>
        {sheet.project} · <b>{sheet.total}</b>{#if sheet.target}&nbsp;(target {sheet.target}){/if} · {sheet.rows.length} songs · printed {printed}
      </p>
    </header>
    <table>
      <thead>
        <tr><th>#</th><th>Start</th><th>Song</th><th>Length</th><th>Into next</th><th>Cue / note</th></tr>
      </thead>
      <tbody>
        {#each sheet.rows as r (r.n)}
          <tr>
            <td class="n">{r.n}</td>
            <td class="t"><b>{r.start}</b></td>
            <td>{r.song}{#if r.from && r.from !== '0:00'}<span class="from">from {r.from} in track</span>{/if}</td>
            <td class="t">{r.length}</td>
            <td class="tr">{r.transition}</td>
            <td class="note">{r.note}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    <p class="foot">Start = time in the medley file. Crossfades overlap into the next song; it still starts on its time.</p>
  </section>
{/if}
