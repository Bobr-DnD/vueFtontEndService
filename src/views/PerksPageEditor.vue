<script setup>
import { ref, toRaw, computed } from 'vue';
import { useRoute } from 'vue-router';
import RepositoryFactory from '@http/RepositoryFactory';
import { asyncHandler } from '@utils/asyncHandler';
import { socket } from '@ws/webSocket'
import { notify } from '@utils/notification';
import { toNewPerk } from '@utils/objects.dto';
import { checkObjectFieldExisting } from '@utils/entityHelper';
import { useSessionStore } from '@/stores/sessionStore';
import useEntityEditor from '@utils/useEntityEditor';

import MasterPageNavigation from '@/components/navigations/MasterPageNavigation.vue';
import Loader from 'vue-spinner/src/SyncLoader.vue'
import SearchInputBlack from '@/components/reusable/SearchInputs/SearchInputBlack.vue';
import Header2 from '@/components/reusable/Titles/Header2.vue';
import PlusButton from '@/components/reusable/Buttons/PlusButton.vue';
import PerkTile from '@/components/admin-page components/Cards/PerkTile.vue';
import InputTextReactive from '@/components/reusable/Inputs/InputTextReactive.vue';
import DropDownPerks from '@/components/reusable/DropDowns/DropDownPerks.vue';
import TextAreaReactive from '@/components/reusable/Inputs/TextAreaReactive.vue';
import ArraySingleStringForm from '@/components/reusable/Forms/ArraySingleStringForm.vue';
import AprroveButtonWithText from '@/components/reusable/Buttons/AprroveButtonWithText.vue';
import RejectButtonWithText from '@/components/reusable/Buttons/RejectButtonWithText.vue';
import UnsavedLabel from '@/components/reusable/UnsavedLabel.vue';
import SelectorButton from '@/components/reusable/Buttons/SelectorButton.vue';

const sessionId = useRoute().params.sessionId
const store = useSessionStore()
const activeTab = ref('base')

const tabs = [
    { id: 'base', label: 'Список навичок' },
    { id: 'edit', label: "Створити/Редагувати річ" }
]

const searchQuery = ref('')
const selectedType = ref('')
const perkNewRequirement = ref({})

const {
    selected: selectedPerk,
    unsavedChanges,
    dirtyFields,
    markDirty,
    buildPatchOps,
    load: loadPerk,
    select: selectPerk,
    discardChanges
} = useEntityEditor({
    toNew: toNewPerk,
    getSourceList: () => store.session.perks,
    afterSelect: () => {
        perkNewRequirement.value = { name: perkNewRequirement.value.name }
        activeTab.value = 'edit'
    }
})

const filteredPerks = computed(() => {
    let perks = toRaw(store.session.perks);

    if (selectedType.value) perks = perks.filter(el => el.type.id === selectedType.value)

    if (searchQuery.value.trim()) {
        const query = searchQuery.value.toLowerCase();
        perks = perks.filter(el =>
            el.name.toLowerCase().includes(query)
        );
    }

    return perks
});

// API functions

async function savePerk() {
    const perk = toRaw(selectedPerk.value)
    perk.ranks = perk.levels.length
    selectedPerk.value.ranks = perk.ranks
    if (dirtyFields.value.has('levels')) markDirty('ranks')

    if (!checkObjectFieldExisting(perk.type)) {
        notify({ message: 'перк повинен мати тип' })
        return
    }

    if (perk.id === 'new') {

        perk.session = sessionId
        const [res, err] = await asyncHandler(
            RepositoryFactory.create('perk', perk)
        )
        if (err) return
        loadPerk(res.data.id, res.data)
    }
    else {
        const [res, err] = await asyncHandler(
            RepositoryFactory.update('perk', perk.id, buildPatchOps())
        )
        if (err) return
        loadPerk(res.data.id, res.data)
    }
    socket.emit('session:updateDataNotify', sessionId);
}

async function deletePerk() {
    const confirmDelete = confirm('Видалити навичку?')
    if (!confirmDelete) return

    const [resPerk, errPerk] = await asyncHandler(
        RepositoryFactory.delete('perk', toRaw(selectedPerk.value.id))
    )
    if (errPerk) return

    socket.emit('session:updateDataNotify', sessionId);
    notify({ message: 'Навичку видалено', type: 'info' })
    loadPerk('new')
}

</script>

<template>

    <MasterPageNavigation v-if="!store.isLoading" />

    <section v-if="!store.isLoading"
        class="h-full p-2 grid grid-cols-[25%_1fr] gap-2 justify-start overflow-hidden font-gothic">

        <section class="p-2 w-full h-full overflow-y-auto space-y-2">

            <div class="w-full flex flex-col justify-start gap-2">

                <SelectorButton class="w-full" v-for="type in tabs" :key="type.id" @click="activeTab = type.id"
                    :id="type.id" :label="type.label" :active="activeTab === type.id ? true : false" />

            </div>

            <div v-if="activeTab === 'edit'" class="w-full flex flex-col gap-2">

                <AprroveButtonWithText @click="savePerk" text="Зберегти зміни"
                    :class="[!unsavedChanges && 'pointer-events-none opacity-50']" class="w-full" />


                <RejectButtonWithText @click="discardChanges" text="Відмінити зміни"
                    :class="[!unsavedChanges && 'pointer-events-none opacity-50']" class="w-full" />

                <RejectButtonWithText v-if="selectedPerk.id !== 'new'" @click="deletePerk" text="Видалити"
                    class="w-full" />

                <UnsavedLabel v-if="unsavedChanges" class="w-full" />
            </div>

        </section>

        <section class="h-full overflow-y-auto">

            <section v-if="activeTab === 'base'" class="space-y-2 w-full grid grid-cols-1">

                <div class="w-full flex flex-wrap justify-center items-center gap-2 justify-self-start">

                    <SelectorButton class="w-full basis-32" @click="selectedType = ''" id="all" label="Всі"
                        :active="selectedType === '' ? true : false" />

                    <SelectorButton class="w-full basis-32" v-for="type in store.session.perkTypes" :key="type.id"
                        @click="selectedType = type.id" :id="type.id" :label="type.name"
                        :active="selectedType === type.id ? true : false" />

                </div>

                <div class="flex justify-center">
                    <SearchInputBlack v-model:searchQuery="searchQuery" class="w-1/2" />
                </div>

                <div class="grid grid-cols-4 gap-4 p-2 max-h-[512px] overflow-y-scroll auto-hide-scroll">
                    <div @click="selectPerk('new')"
                        :class="selectedPerk.id === 'new' && 'outline outline-4 outline-offset-[-1px] outline-brand-accent'"
                        class="p-1 rounded-2xl flex justify-center items-center hover:cursor-pointer">
                        <PlusButton class="w-full h-full" />
                    </div>

                    <PerkTile v-for="perk in filteredPerks" :key="perk.id" :perk="perk" @click="selectPerk(perk.id)"
                        :class="selectedPerk.id === perk.id && 'outline outline-4 outline-offset-[-1px] outline-brand-accent'" />
                </div>

            </section>

            <section v-if="activeTab === 'edit'" class="grid grid-cols-4 gap-2 items-center justify-start">

                <InputTextReactive class="col-span-3" placeholder="Назва" fieldName="name"
                    v-model:inputValue="selectedPerk.name" @update:inputValue="markDirty('name')" type="text"
                    :important="true" />

                <DropDownPerks label="Тип перку" entity_name="perkType" v-model:selected="selectedPerk.type"
                    @update:selected="markDirty('type')" :entity_array="store.session.perkTypes" :important="true" />

                <div class="col-span-full text-lg font-gothic">
                    <div>Прив'язка до персонажа:</div>
                    <select v-model="selectedPerk.character" @change="markDirty('character')"
                        class="w-full appearance-none p-2 m-1 border-2 rounded-lg border-light_gray text-brand-ink font-gothic focus:outline-none focus:ring-2 focus:ring-brand-ink transition cursor-pointer">
                        <option :value="null">Усі персонажі</option>
                        <option v-for="character in store.session.characters" :key="character.id"
                            :value="character.id">{{ character.name }}</option>
                    </select>
                </div>

                <InputTextReactive class="col-span-full" placeholder="Опис" fieldName="description"
                    v-model:inputValue="selectedPerk.description" @update:inputValue="markDirty('description')"
                    type="text" />

                <TextAreaReactive class="col-span-full" label="Записки Майстра" v-model:value="selectedPerk.notes"
                    @update:value="markDirty('notes')" />

                <Header2 class="justify-self-start col-span-full mx-2"
                    :label="'Рівні перку(' + selectedPerk.levels.length + '):'" />

                <ArraySingleStringForm class="col-span-full" v-model:array="selectedPerk.levels"
                    @update:array="markDirty('levels')" array_name="levels" label="Опис кожного рівня" />

            </section>

        </section>


    </section>

    <div v-if="store.isLoading" class="text-center py-6">
        <Loader />
    </div>

</template>
