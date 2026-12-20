<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { SPEEDS, saveSpeed, speedLabel, practiceSeconds } from '../lib/speed';
  import { formatTime } from '../lib/time';

  /** Length of what's being played, to show how long a practice run takes. */
  let { seconds = 0 }: { seconds?: number } = $props();

  function choose(s: number) { app.speed = s; saveSpeed(s); }
</script>

<div class="speed stack">
  <div class="row wrapline" style="justify-content:space-between">
    <span class="small"><b>Practice speed</b></span>
    <div class="seg" role="group" aria-label="Practice speed">
      {#each SPEEDS as s}
        <button aria-pressed={app.speed === s} onclick={() => choose(s)}>{speedLabel(s)}</button>
      {/each}
    </div>
  </div>
  <p class="tiny muted" style="margin:4px 0 0">
    {#if app.speed < 1}
      Same pitch, slower. {#if seconds}Plays in {formatTime(practiceSeconds(seconds, app.speed), 0)}.{/if}
    {/if}
    For listening only: the downloaded file is always 100%.
  </p>
</div>

<style>
  .speed .seg button { padding: 6px 8px; font-variant-numeric: tabular-nums; }
  @media (max-width: 400px) { .speed .seg button { padding: 6px 6px; font-size: 0.82rem; } }
</style>
