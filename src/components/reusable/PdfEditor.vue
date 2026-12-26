<script setup>
import { ref } from 'vue';
import RepositoryFactory from '@http/RepositoryFactory';
import { asyncHandler } from '@utils/asyncHandler';
import { notify } from '@utils/notification';
import { ArrowUpTrayIcon, DocumentTextIcon, ArrowTopRightOnSquareIcon } from '@heroicons/vue/24/solid';
import DeleteButton from './Buttons/DeleteButton.vue';

const pdf = defineModel('pdf', { type: String, default: null })

const props = defineProps({
    label: {
        type: String,
        default: 'PDF'
    }
})

const fileInput = ref(null)
const isDragging = ref(false)

async function loadPdf(file) {
    if (file.type !== 'application/pdf') {
        notify({ message: 'Будь ласка, завантажте файл у форматі PDF', type: 'error' })
        return
    }

    // Replacing an already-set lore document is a one-way action from the
    // reader's perspective (the old one stops being reachable the moment this
    // resolves), so it gets a confirmation the same way other replace/delete
    // actions in this app do, unlike a fresh upload with nothing to lose yet.
    if (pdf.value && !confirm('Замінити поточний файл лору новим? Попередній файл буде видалено.')) {
        return
    }

    const previousUrl = pdf.value

    const formData = new FormData();
    formData.append('file', file)

    const [res, err] = await asyncHandler(
        RepositoryFactory.createFile('storage', formData)
    )
    if (err) {
        notify({ message: err.message, type: 'error' })
        return
    }

    pdf.value = res.data

    if (previousUrl) {
        const previousFileName = previousUrl.split('images/')[1]
        await asyncHandler(RepositoryFactory.deleteFile('storage', previousFileName))
    }
}

function onFileInputChange() {
    const file = fileInput.value.files[0]
    if (file) loadPdf(file)
    fileInput.value.value = null
}

function onDrop(event) {
    isDragging.value = false
    const file = event.dataTransfer.files[0]
    if (file) loadPdf(file)
}

async function deletePdf() {
    if (!confirm('Видалити файл лору?')) return

    const fileName = pdf.value.split('images/')[1]

    const [res, err] = await asyncHandler(
        RepositoryFactory.deleteFile('storage', fileName)
    )
    if (err) {
        notify({ message: err.message, type: 'error' })
        return
    }
    notify({ message: res.data.message, type: 'success' })

    pdf.value = null
}
</script>

<template>
    <div class="flex flex-col justify-center items-center gap-2">

        <div @click="fileInput.click()" @dragenter.prevent="isDragging = true" @dragover.prevent="isDragging = true"
            @dragleave.prevent="isDragging = false" @drop.prevent="onDrop" :class="[
                'w-full max-w-md h-32 flex flex-col items-center justify-center gap-2 rounded-xl border-4 border-dashed hover:cursor-pointer transition-colors duration-200 text-brand-faint',
                isDragging ? 'border-state-success-accent' : 'border-brand-accent'
            ]">
            <DocumentTextIcon class="w-8 h-8" />
            <span class="font-gothic text-sm">{{ pdf ? 'Замінити файл' : 'Перетягніть PDF сюди або натисніть' }}</span>
        </div>

        <input ref="fileInput" type="file" accept="application/pdf" class="hidden" @change="onFileInputChange" />

        <div class="w-full max-w-md flex gap-2 h-14">
            <button @click="fileInput.click()" class="w-full flex items-center justify-center gap-2 px-5 py-3 font-gothic text-lg font-semibold
         text-brand-text bg-brand-surface border-2 border-brand-base rounded-xl">
                <ArrowUpTrayIcon class="w-6 h-6" />
                Завантажити {{ label }}
            </button>

            <a v-if="pdf" :href="pdf" target="_blank" rel="noopener"
                class="h-14 w-14 shrink-0 flex items-center justify-center rounded-xl bg-brand-surface border-2 border-brand-base text-brand-text"
                title="Відкрити в новій вкладці">
                <ArrowTopRightOnSquareIcon class="w-6 h-6" />
            </a>

            <DeleteButton v-if="pdf" class="h-14 w-14 bg-brand-accent text-brand-text" @click="deletePdf" />
        </div>

    </div>
</template>
