<script setup>
import { ref, toRaw, watch, computed } from 'vue';
import { useSessionStore } from '@/stores/sessionStore';
import { useThemeStore } from '@/stores/themeStore';
import { useRoute } from 'vue-router';
import { notify } from '@utils/notification';
import { asyncHandler } from '@utils/asyncHandler';
import RepositoryFactory from '@http/RepositoryFactory';

import MasterPageNavigation from '@/components/navigations/MasterPageNavigation.vue';
import ImageEditor from '@/components/reusable/ImageEditor.vue';
import InputTextReactive from '@/components/reusable/Inputs/InputTextReactive.vue';
import TextAreaReactive from '@/components/reusable/Inputs/TextAreaReactive.vue';
import SelectorButton from '@/components/reusable/Buttons/SelectorButton.vue';
import AprroveButtonWithText from '@/components/reusable/Buttons/AprroveButtonWithText.vue';
import RejectButtonWithText from '@/components/reusable/Buttons/RejectButtonWithText.vue';
import UnsavedLabel from '@/components/reusable/UnsavedLabel.vue';

import ArrayStringFormWIcons from '@/components/reusable/Forms/ArrayStringFormWIcons.vue';
import ArrayStringFromWColorPicker from '@/components/reusable/Forms/ArrayStringFromWColorPicker.vue';
import ThemeEditor from '@/components/reusable/Forms/ThemeEditor.vue';
import Header1 from '@/components/reusable/Titles/Header1.vue';
import InputPassword from '@/components/reusable/Inputs/InputPassword.vue';
import CustomFieldTile from '@/components/reusable/CustomFieldTile.vue';
import CustomFieldsEditor from '@/components/reusable/CustomFieldsEditor.vue';
import DiceLoader from '@/components/reusable/Loaders/DiceLoader.vue';


const store = useSessionStore()
const themeStore = useThemeStore()
const sessionId = useRoute().params.sessionId

// Live preview: push in-progress edits straight to the page while this
// editor is open. Discarding reverts editedSession.theme to the saved one,
// which this watcher picks up and re-applies automatically.
watch(
    () => store.editedSession?.theme,
    (theme) => theme && themeStore.applyTheme(theme),
    { deep: true }
)

const oldPass = ref('')
const newPass = ref('')
const confirmPass = ref('')
const canChange = ref(false)

const oldAdminPass = ref('')
const newAdminPass = ref('')
const confirmAdminPass = ref('')
const canChangeAdmin = ref(false)

const activeTab = ref('base')
const fileInput = ref(null)

const tabs = [
    { id: 'base', label: 'Характеристики' },
    { id: 'types', label: "Типи об'єктів" },
    { id: 'shared', label: 'Спільні ресурси' },
    { id: 'branding', label: 'Брендування' },
    { id: 'security', label: 'Налаштування сесії' }
]

function updateSharedFields(fields) {
    store.editedSession.sharedFields = fields
    store.markDirty('sharedFields')
}

function addSharedField(object) {
    store.editedSession.sharedFields.push(object)
    store.markDirty('sharedFields')
}

const fileRequest = ref({})

function loadoutsLimitField(key) {
    return computed({
        get: () => store.editedSession.loadoutsLimit?.[key] ?? '',
        set: (val) => {
            store.editedSession.loadoutsLimit[key] = val === '' ? null : Number(val)
            store.markDirty('loadoutsLimit')
        }
    })
}

const loadoutsLimitCount = loadoutsLimitField('loadouts')
const itemsLimitCount = loadoutsLimitField('items')
const perksLimitCount = loadoutsLimitField('perks')

const entitiesList = [
    {
        id: 'characters', label: 'Персонажі'
    },
    {
        id: 'entities', label: 'Інвентар'
    },
    {
        id: 'perks', label: 'Навички'
    },
    {
        id: 'effects', label: 'Ефекти'
    }
]

async function changePassword() {
    const validationErrors = validatePasses(newPass.value, confirmPass.value)

    if (validationErrors.length > 0) {
        validationErrors.forEach(error => notify({ message: error, type: 'error' }))
        return
    }

    await store.changePassword(sessionId, toRaw(newPass.value), toRaw(oldPass.value), 'password')

    clearPasses()
    return
}

async function changeAdminPassword() {
    const validationErrors = validatePasses(newAdminPass.value, confirmAdminPass.value)

    if (validationErrors.length > 0) {
        validationErrors.forEach(error => notify({ message: error, type: 'error' }))
        return
    }

    await store.changePassword(sessionId, toRaw(newAdminPass.value), toRaw(oldAdminPass.value), 'adminPassword')

    clearAdminPasses()
    return
}
async function exportFile() {
    if (!fileRequest.value.type) {
        notify({ message: 'Виберіть тип файлу', type: 'error' })
        return
    }

    const [res, err] = await asyncHandler(
        RepositoryFactory.exportEntity(sessionId, fileRequest.value.type)
    )
    if (err) return

    console.log(res)
}

function validatePasses() {
    const errors = []

    if (newPass.value.trim().length < 8) {
        errors.push('Мінімальна довжина пароля - 8 символів')
    }

    if (newPass.value !== confirmPass.value) {
        errors.push('Паролі не співпадають')
    }

    return errors
}

function clearPasses() {
    oldPass.value = ''
    newPass.value = ''
    confirmPass.value = ''
}

function clearAdminPasses() {
    oldAdminPass.value = ''
    newAdminPass.value = ''
    confirmAdminPass.value = ''
}

watch([oldPass, newPass, confirmPass], () => {
    if (oldPass.value.length !== 0 && newPass.value.length !== 0 && confirmPass.value.length !== 0)
        canChange.value = true
})

watch([oldAdminPass, newAdminPass, confirmAdminPass], () => {
    if (oldAdminPass.value.length !== 0 && newAdminPass.value.length !== 0 && confirmAdminPass.value.length !== 0)
        canChangeAdmin.value = true
})

</script>

<template>

    <MasterPageNavigation v-if="!store.isLoading" />

    <div v-if="!store.isLoading" class="grid grid-cols-[25%_1fr] overflow-hidden">

        <section class="p-4 w-full flex flex-col justify-start gap-2 font-gothic overflow-y-auto">
            <SelectorButton v-for="tab in tabs" @click="activeTab = tab.id" :key="tab.id" :id="tab.id"
                :label="tab.label" :active="activeTab === tab.id ? true : false" />
            <AprroveButtonWithText @click="store.saveSession(sessionId)" class="w-full" text="Зберегти зміни"
                :class="[!store.unsavedChanges && 'pointer-events-none opacity-50']" />
            <RejectButtonWithText @click="store.discardChanges(sessionId)" class="w-full" text="Відминити зміни"
                :class="[!store.unsavedChanges && 'pointer-events-none opacity-50']" />
            <UnsavedLabel v-if="store.unsavedChanges" />
        </section>

        <section class="m-4 p-2 overflow-y-auto">
            <div v-if="activeTab === 'base'" class="grid grid-cols-2 gap-2">
                <ImageEditor class="w-full col-span-2" v-model:image="store.editedSession.image"
                    @update:image="store.markDirty('image')" label="Session image" />

                <InputTextReactive class="col-span-full" placeholder="Назва сесії" fieldName="Sessionname" type="text"
                    :important="true" v-model:inputValue="store.editedSession.name"
                    @update:inputValue="store.markDirty('name')" />

                <TextAreaReactive class="col-span-2" label="Записки майстра"
                    v-model:value="store.editedSession.notes" @update:value="store.markDirty('notes')" />

                <!-- <Header1 class="col-span-2 font-medium" label="Список кастомних полей" />

                <div v-for="(field, index) in store.editedSession.customFields" :key="field.id">
                    <CustomFieldTile v-model:customField="store.editedSession.customFields[index]" :field_removable="true"
                        :callback_remove="store.removeCustomField" />
                </div>

                <div class="col-span-2">
                    <CustomFieldsEditor name="customFields" :callback="store.addCustomField" />
                </div> -->

            </div>

            <div v-if="activeTab === 'types'" class="grid grid-cols-2 gap-4">

                <ArrayStringFormWIcons v-model:array="store.editedSession.entityTypes"
                    @update:array="store.markDirty('entityTypes')" label="Інвентар" :setIcon="true" />

                <ArrayStringFormWIcons v-model:array="store.editedSession.currencyTypes"
                    @update:array="store.markDirty('currencyTypes')" label="Валюти" :setIcon="true" />

                <ArrayStringFormWIcons v-model:array="store.editedSession.characteristicsList"
                    @update:array="store.markDirty('characteristicsList')" label="Характеристики" />

                <ArrayStringFromWColorPicker v-model:array="store.editedSession.perkTypes"
                    @update:array="store.markDirty('perkTypes')" label="Типи перків" />

                <ArrayStringFormWIcons v-model:array="store.editedSession.fightStatuses"
                    @update:array="store.markDirty('fightStatuses')" label="Статуси бою" :setIcon="true" />

            </div>

            <div v-if="activeTab === 'shared'" class="grid grid-cols-1 gap-4">

                <Header1 label="Спільні ресурси сесії (бачать і редагують усі гравці):" />

                <CustomFieldTile :fields="store.editedSession.sharedFields" @update:fields="updateSharedFields" />

                <CustomFieldsEditor name="sharedFields" :callback="addSharedField" />

            </div>

            <div v-if="activeTab === 'branding'" class="grid grid-cols-2 gap-4">

                <ThemeEditor v-model:theme="store.editedSession.theme" @update:theme="store.markDirty('theme')" />

            </div>

            <div v-if="activeTab === 'security'" class="grid grid-cols-[512px_300px_1fr] gap-4">

                <div class="grid grid-cols-1 gap-4">

                    <Header1 label="Змінити пароль гравця:" />

                    <form @submit.prevent @keyup.enter="changePassword" class="flex flex-col gap-2">
                        <InputPassword v-model:passString="oldPass" />
                        <InputPassword :new="true" v-model:passString="newPass" />
                        <InputPassword :confirm="true" v-model:passString="confirmPass" />
                    </form>

                    <AprroveButtonWithText text="Змінити пароль" @click="changePassword"
                        :class="[!canChange && 'pointer-events-none opacity-50']" />

                    <Header1 label="Змінити пароль майстра:" />

                    <form @submit.prevent @keyup.enter="changeAdminPassword" class="flex flex-col gap-2">
                        <InputPassword v-model:passString="oldAdminPass" />
                        <InputPassword :new="true" v-model:passString="newAdminPass" />
                        <InputPassword :confirm="true" v-model:passString="confirmAdminPass" />
                    </form>

                    <AprroveButtonWithText text="Змінити пароль" @click="changeAdminPassword"
                        :class="[!canChangeAdmin && 'pointer-events-none opacity-50']" />

                    <RejectButtonWithText text="Видалити сесію" @click="store.deleteSession(sessionId)" />
                </div>

                <div class="grid grid-cols-1 gap-4">

                    <Header1 label="Ліміти профілів спорядження:" />

                    <InputTextReactive fieldName="loadoutsLimit-loadouts" label="Кількість профілів" type="number"
                        placeholder="Без ліміту" v-model:inputValue="loadoutsLimitCount" />

                    <InputTextReactive fieldName="loadoutsLimit-items" label="Предметів у профілі" type="number"
                        placeholder="Без ліміту" v-model:inputValue="itemsLimitCount" />

                    <InputTextReactive fieldName="loadoutsLimit-perks" label="Перків у профілі" type="number"
                        placeholder="Без ліміту" v-model:inputValue="perksLimitCount" />

                </div>

                <!-- <div class="space-y-2 grid auto-rows-min justify-self-center justify-items-center">
                    <Header1 label="Експорт\Імпорт:" />

                    <RadioSelector :radios="[{ id: 'export', label: 'Експорт' }, { id: 'import', label: 'Імпорт' }]"
                        v-model:modelValue="fileRequest.method" />

                    <RadioSelector :radios="entitiesList" v-model:modelValue="fileRequest.type" />

                    <div v-if="fileRequest.method === 'import'">

                        <input ref="fileInput" type="file" accept="file/*" class="hidden" @change="loadImage" />

                        <button @click="fileInput.click()" class="flex items-center justify-center gap-2 p-4 font-gothic text-md font-semibold
         text-brand-text bg-brand-surface border-2 border-brand-base rounded-lg">
                            <ArrowUpTrayIcon class="w-6 h-6" />
                            Завантажити зображення
                        </button>
                    </div>

                    <div v-if="fileRequest.method === 'export'" class="w-1/2">
                        <ApproveButton class="w-full" @click="exportFile()" />
                    </div>

                </div> -->

            </div>

        </section>
    </div>

    <div v-if="store.isLoading" class="w-full h-full text-center py-6 flex flex-col gap-10 justify-center items-center">
        <DiceLoader />
    </div>

</template>