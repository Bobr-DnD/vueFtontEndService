<script setup>
import { ref, watch } from 'vue';
import PlusButton from '../Buttons/PlusButton.vue';
import DeleteButton from '../Buttons/DeleteButton.vue';

const props = defineProps({
    array: {
        type: Array,
        required: true
    },
    label: {
        type: String,
        required: true
    }
})

const emit = defineEmits(['update:array'])

const arrayLocal = ref()

watch(
    () => props.array,
    (val) => {
        arrayLocal.value = val.map(el => ({ ...el }))
    },
    { immediate: true, deep: true }
)

function addItem() {
    arrayLocal.value.push({
        id: crypto.randomUUID(),
        name: '',
        color: '#3bff00'
    })
    update()
}

function removeItem(id) {
    arrayLocal.value = arrayLocal.value.filter(el => el.id !== id)
    update()
}

function update() {
    emit('update:array', arrayLocal.value)
}

function updateColor(id, color) {
    arrayLocal.value.forEach(el => {
        if (el.id === id) el.color = color
    })
    update()
}

</script>

<template>
    <div class="grid grid-cols-1 gap-2 font-gothic content-start">

        <h1 class="text-2xl ">{{ props.label }}:</h1>
        <h1 v-if="arrayLocal.length === 0" class="text-xl ">Пусто</h1>

        <div v-for="item in arrayLocal" :key="item.id" class="grid gap-4 grid-cols-[1fr_40px_40px]">

            <input v-model.lazy="item.name" type="text" placeholder="Назва" @change="update" :id="item.id"
                class="p-2 border-2 text-md border-brand-base rounded-lg text-brand-ink w-full focus:outline-none focus:ring-2 focus:ring-brand-ink transition" />

            <input type="color" :value="item.color || '#3BFF00'" @change="updateColor(item.id, $event.target.value)" :id="`${item.id}-color`"
                class="w-full h-full p-0">

            <DeleteButton class="bg-brand-accent text-brand-text h-12 w-12" @click="removeItem(item.id)" />

        </div>

        <PlusButton  @click="addItem" />
    </div>
</template>