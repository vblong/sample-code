export enum PromptSettingType {
    INPUT = "input",
    OUTPUT = "output",
}

export enum PromptSettingDataType {
    STRING = "string",
    INT = "int",
    FLOAT = "float",
    FILE_NAME = "file_name",
    BOOLEAN = "boolean",
}

export interface PromptSettingEntry {
    key: string;
    type: PromptSettingType;
    description: string;
    required: boolean;
    dataType: PromptSettingDataType;
    orderKey?: string;
    orderOptionKey?: "model" | "prompt" | "characters" | "negativePrompt";
}

export const TXT2IMG_SETTINGS: PromptSettingEntry[] = [
    {
        key: "1.inputs.ckpt_name",
        type: PromptSettingType.INPUT,
        required: true,
        dataType: PromptSettingDataType.STRING,
        description: "model name",
        orderOptionKey: "model",
    },
    {
        key: "2.inputs.text",
        type: PromptSettingType.INPUT,
        required: true,
        dataType: PromptSettingDataType.STRING,
        description: "positive prompt",
        orderOptionKey: "prompt",
    },
    {
        key: "3.inputs.text",
        type: PromptSettingType.INPUT,
        required: true,
        dataType: PromptSettingDataType.STRING,
        description: "negative prompt",
        orderOptionKey: "negativePrompt",
    },
    {
        key: "4.inputs.width",
        type: PromptSettingType.INPUT,
        required: false,
        dataType: PromptSettingDataType.INT,
        orderKey: "width",
        description: "output width",
    },
    {
        key: "4.inputs.height",
        type: PromptSettingType.INPUT,
        required: false,
        dataType: PromptSettingDataType.INT,
        description: "output height",
        orderKey: "height",
    },
];
