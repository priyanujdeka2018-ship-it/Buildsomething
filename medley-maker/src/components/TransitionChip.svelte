<script lang="ts">
  import type { Clip, TransitionType } from '../lib/types';

  let { clip, previewing, onpreview }: { clip: Clip; previewing: boolean; onpreview: () => void } = $props();

  const options: [TransitionType, string][] = [['cut', 'Cut'], ['crossfade', 'Crossfade'], ['fadedown', 'Fade down']];
  const seconds = [0.5, 1, 1.5, 2, 3, 4, 5];

  function choose(t: TransitionType) {
    clip.transition = t;
    if (t !== 'cut' && !(clip.seconds > 0)) clip.seconds = 2;
  }
</script>

<div class="chip row wrapline" aria-label="Transition">
  <div class="seg" role="group">
    {#each options as [value, label]}
      <button aria-pressed={clip.transition === value} onclick={() => choose(value)}>{label}</button>
    {/each}
  </div>
  {#if clip.transition !== 'cut'}
    <select class="field secs" bind:value={clip.seconds} aria-label="Transition length">
      {#each seconds as s}<option value={s}>{s} s</option>{/each}
      {#if !seconds.includes(clip.seconds)}<option value={clip.seconds}>{clip.seconds} s</option>{/if}
    </select>
  {/if}
  <button class="btn small" onclick={onpreview} disabled={previewing} aria-label="Preview this transition">
    {previewing ? '…' : '▶'}<span class="hear">Hear</span>
  </button>
</div>

<style>
  .chip { justify-content: center; padding: 6px 0; position: relative; }
  .chip::before { content: ''; position: absolute; left: 50%; top: 0; bottom: 0; border-left: 2px dotted var(--line); z-index: -1; }
  .secs { width: auto; min-height: 36px; padding: 0 6px; border-radius: 999px; }
  .chip { gap: 6px; }
  .chip .seg button { padding: 6px 9px; }
  @media (max-width: 400px) { .chip .seg button { padding: 6px 7px; font-size: 0.85rem; } .chip .btn.small { padding: 0 8px; } }
</style>
