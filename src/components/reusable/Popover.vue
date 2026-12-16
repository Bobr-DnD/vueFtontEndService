<script setup>
import { ref, computed, watch, onBeforeUnmount, nextTick } from 'vue'

const props = defineProps({
    text: { type: Array, default: () => [] } // lines shown in the popover, one per entry - falsy/empty ones are skipped
})

// Attrs (class, etc.) go on the actual trigger element below, not on this
// component's own (multi-root, because of the Teleport) template root.
defineOptions({ inheritAttrs: false })

const triggerEl = ref(null)
const popoverEl = ref(null)
const hovering = ref(false)
const clicked = ref(false)
const position = ref({ top: 0, left: 0 })

// Touch browsers (iOS Safari especially) fire a synthetic mouseenter on tap
// but never a matching mouseleave until a *different* hoverable element is
// touched - so without this, `hovering` gets stuck true after the first tap
// and the popover can never close via "tap elsewhere" (clicked does get
// cleared, but hovering alone keeps `visible` true forever). Gating the
// hover handlers to devices that actually support real hover keeps the two
// interaction modes - hover on desktop, tap-toggle on touch - fully separate.
const supportsHover = typeof window !== 'undefined'
    && window.matchMedia('(hover: hover) and (pointer: fine)').matches

const lines = computed(() => props.text.filter(Boolean))
// Nothing to show -> no popover at all, rather than an empty floating box.
// A caller that wants the hover/tap affordance to always confirm itself
// (even with no real content) should pass a fallback string of its own.
const visible = computed(() => lines.value.length > 0 && (hovering.value || clicked.value))

const POPOVER_WIDTH = 224 // matches w-56 below

// Placed below the trigger first (the common case); once it's actually in
// the DOM and its real height is known (the watcher below, which fires once
// `visible` itself turns true - not tied to this function's own call order
// relative to the hovering/clicked write that triggers that), it's flipped
// above instead if it would otherwise run off the bottom of the screen
// (the height isn't knowable up front since the content is arbitrary length).
let triggerRect = null

function place() {
    triggerRect = triggerEl.value?.getBoundingClientRect() ?? null
    if (!triggerRect) return
    position.value = {
        top: triggerRect.bottom + 6,
        left: Math.min(Math.max(triggerRect.left, 8), window.innerWidth - POPOVER_WIDTH - 8)
    }
}

watch(visible, async (isVisible) => {
    if (!isVisible || !triggerRect) return
    const rect = triggerRect

    await nextTick()
    const popoverRect = popoverEl.value?.getBoundingClientRect()
    if (!popoverRect) return

    if (popoverRect.bottom > window.innerHeight - 8) {
        position.value = { top: Math.max(rect.top - popoverRect.height - 6, 8), left: position.value.left }
    }
})

function onEnter() {
    if (!supportsHover) return
    place()
    hovering.value = true
}

function onLeave() {
    if (!supportsHover) return
    hovering.value = false
}

function onClick() {
    if (clicked.value) {
        clicked.value = false
        return
    }
    place()
    clicked.value = true
}

function onDocumentClick(event) {
    if (!clicked.value || triggerEl.value?.contains(event.target)) return
    clicked.value = false
}

document.addEventListener('click', onDocumentClick, true)
onBeforeUnmount(() => document.removeEventListener('click', onDocumentClick, true))
</script>

<template>
    <div ref="triggerEl" v-bind="$attrs" @mouseenter="onEnter" @mouseleave="onLeave" @click="onClick">
        <slot />
    </div>

    <Teleport to="body">
        <div v-if="visible" ref="popoverEl" :style="{ top: position.top + 'px', left: position.left + 'px' }"
            class="fixed z-40 w-56 p-2 rounded-lg bg-brand-base border-2 border-brand-surface shadow-xl text-xs text-brand-text whitespace-pre-wrap pointer-events-none space-y-1">
            <div v-for="(line, i) in lines" :key="i">{{ line }}</div>
        </div>
    </Teleport>
</template>
