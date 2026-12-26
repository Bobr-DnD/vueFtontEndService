<script setup>
import { computed } from 'vue';
import { ArrowTopRightOnSquareIcon } from '@heroicons/vue/24/solid';

const props = defineProps({
    pdfUrl: { type: String, default: null }
})

// <embed type="application/pdf"> doesn't render inline on mobile - instead
// of showing the PDF, the browser hands it off to the OS as a file to open
// in a native app ("open in app" prompt instead of displaying on the page).
// Google's viewer loads as a normal web page (not a native PDF resource), so
// it renders inline consistently everywhere, with its own zoom/page-nav
// built in - no PDF.js dependency or custom viewer UI needed. Requires the
// PDF url to be publicly reachable (ours always is - Firebase Storage files
// are uploaded with public:true).
const viewerUrl = computed(() => props.pdfUrl
    ? `https://docs.google.com/viewer?url=${encodeURIComponent(props.pdfUrl)}&embedded=true`
    : null)
</script>

<template>
    <div class="w-full p-2 sm:p-6 rounded-xl border-2 sm:border-4 border-brand-base bg-brand-surface shadow-[0_0_35px_rgba(0,0,0,0.6)]">

        <template v-if="pdfUrl">
            <!-- A link straight to the raw file stays as a fallback/alternative
             alongside the viewer - e.g. if Google's viewer service is ever
             unreachable, or someone wants to download/annotate the PDF in
             their own app rather than just read it inline. -->
            <a :href="pdfUrl" target="_blank" rel="noopener"
                class="w-fit mx-auto px-4 py-2 mb-2 flex items-center justify-center gap-2 rounded-lg bg-brand-base text-brand-text font-gothic text-sm md:hover:cursor-pointer md:hover:bg-brand-accent-hover">
                <ArrowTopRightOnSquareIcon class="w-4 h-4" />
                Відкрити PDF в новій вкладці
            </a>

            <iframe :src="viewerUrl" title="Лор"
                class="w-full h-[70vh] sm:h-[75vh] rounded-lg border-2 border-brand-accent bg-white"></iframe>
        </template>

        <div v-else
            class="w-full h-[50vh] flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-brand-accent text-brand-faint font-gothic text-lg">
            <span>Лор ще не додано</span>
        </div>

    </div>
</template>
