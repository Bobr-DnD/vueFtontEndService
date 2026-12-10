<script setup>
import { Minus } from '@lucide/vue';

defineProps({
    disabled: { type: Boolean, default: false }
})
</script>

<template>
    <button type="button" :disabled="disabled" :class="disabled
        ? 'bg-brand-muted border-brand-muted text-brand-faint cursor-not-allowed'
        : 'bg-state-error md:hover:bg-state-error/75 border-state-error text-state-text-white md:hover:cursor-pointer'"
        class="p-2 flex justify-center items-center text-center rounded-xl border-2 font-medium select-none">
        <Minus class="w-6 h-6" />
    </button>
</template>
