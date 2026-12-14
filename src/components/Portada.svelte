<script lang="ts">
  import { urlArchivo } from '../lib/repo/archivos';
  let { id, titulo }: { id: string | null; titulo: string } = $props();
  let url = $state<string | null>(null);
  $effect(() => {
    url = null;
    if (id) urlArchivo(id).then((u) => (url = u));
  });
</script>

<div class="portada">
  {#if url}<img src={url} alt={'Portada de ' + titulo} loading="lazy" />{:else}<span>{titulo}</span>{/if}
</div>
