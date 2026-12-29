import axios from "axios";
import { API } from "../../../consts.js";
import fs from "fs";

export enum ComfyJobStatus {
    SUCCESS = "success",
    ERROR = "error",
}

export class ComfyUIService {
    async getQueue() {
        try {
            const response = await axios.get(API.ComfyUI.queue);
            return response?.data;
        } catch (err: any) {
            throw new Error(err);
        }
    }

    async jobStatus(id: string): Promise<ComfyJobStatus> {
        try {
            const response: any = await this.getHistory(id);
            if (response?.[id]?.status?.status_str === ComfyJobStatus.ERROR)
                return ComfyJobStatus.ERROR;
            return ComfyJobStatus.SUCCESS;
        } catch (err: any) {
            throw new Error(err);
        }
    }

    async getHistory(id: string) {
        try {
            const response = await axios.get(`${API.ComfyUI.history}/${id}`);
            return response?.data;
        } catch (err: any) {
            throw new Error(err);
        }
    }

    async downloadImage(
        comfyHistory: any,
        comfyJobId: string,
        saveFileName: string,
        nodeId: string,
    ) {
        try {
            if (saveFileName?.length === 0) throw new Error("File name is empty");

            const outputObj = comfyHistory?.[comfyJobId]?.outputs?.[nodeId]?.images;

            if (Object.keys(outputObj).length === 0)
                throw new Error("Output image not found");

            const { filename, subfolder, type } = outputObj[0];

            if (!filename?.length || !type?.length)
                throw new Error("Extracting output failed");

            const response = await axios.get(
                `${API.ComfyUI.download}?filename=${filename}&subfolder=${subfolder}&type=${type}`,
                { responseType: "arraybuffer" },
            );

            fs.writeFileSync(`./uploads/${saveFileName}`, response.data);

            return true;
        } catch (err: any) {
            throw new Error(err);
        }
    }

    async downloadImageAuto(
        comfyHistory: any,
        comfyJobId: string,
        saveFileName: string,
        filenameKey: string = "",
    ) {
        try {
            if (saveFileName?.length === 0) throw new Error("File name is empty");
            if (!comfyHistory?.[comfyJobId]?.outputs)
                throw new Error("Comfy history does not have output object");

            console.log("searching for output object with key", filenameKey);
            const outputObject = this.searchComfyHistoryOutputObject(
                comfyHistory[comfyJobId],
                filenameKey,
            );

            console.log("found this object to download", outputObject);

            if (!outputObject) {
                throw new Error("Error extracting result");
            }

            console.log("and save to file", saveFileName);

            const { filename, subfolder, type } = outputObject;

            if (!filename?.length || !type?.length)
                throw new Error("Extracting output failed");

            const response = await axios.get(
                `${API.ComfyUI.download}?filename=${filename}&subfolder=${subfolder}&type=${type}`,
                { responseType: "arraybuffer" },
            );

            fs.writeFileSync(`./uploads/${saveFileName}`, response.data);

            return true;
        } catch (err: any) {
            throw new Error(err);
        }
    }

    async downloadVideoAuto(
        comfyHistroy: any,
        comfyJobId: string,
        saveFileName: string,
        filenameKey: string = "",
    ) {
        try {
            if (saveFileName?.length === 0) throw new Error("File name is empty");
            if (!comfyHistroy?.[comfyJobId]?.outputs)
                throw new Error("Comfy histroy does not have output object");

            console.log("Searching for output object with key", filenameKey);

            const outputObject = this.searchComfyHistoryOutputObject(
                comfyHistroy[comfyJobId],
                filenameKey,
            );

            console.log("Found this object to download", outputObject);
            console.log("and save to file", saveFileName);

            if (!outputObject) throw new Error("Error extracting result");

            const { filename, subfolder, type } = outputObject;

            if (!filename?.length || !type?.length)
                throw new Error("Extracting output failed");

            const response = await axios.get(
                `${API.ComfyUI.download}?filename=${filename}&subfolder=${subfolder}&type=${type}`,
                { responseType: "arraybuffer" },
            );

            fs.writeFileSync(`./uploads/${saveFileName}`, response.data);

            return true;
        } catch (err: any) {
            throw new Error(err);
        }
    }

    searchComfyHistoryOutputObject(
        comfyHistoryObject: any,
        filenameKey: string = "",
    ): any {
        if (typeof comfyHistoryObject !== "object") return null;
        if (!comfyHistoryObject) return null;
        const keys = Object.keys(comfyHistoryObject);
        if (keys.length === 0) return null;
        const fileNameObject = keys.find((k) => k === "filename");
        const subfolderObject = keys.find((k) => k === "subfolder");
        const typeObject = keys.find((k) => k === "type");
        if (fileNameObject && subfolderObject && typeObject) {
            if (comfyHistoryObject[typeObject] === "output") {
                console.log(
                    "potential object, checking key",
                    filenameKey,
                    comfyHistoryObject["filename"],
                    comfyHistoryObject["filename"].indexOf(filenameKey),
                    comfyHistoryObject["filename"].includes(filenameKey),
                );
                if (
                    filenameKey.length &&
                    comfyHistoryObject["filename"].includes(filenameKey) === false
                )
                    return null;
                return comfyHistoryObject;
            }
            return null;
        }
        for (const k of keys) {
            const result = this.searchComfyHistoryOutputObject(
                comfyHistoryObject[k],
                filenameKey,
            );
            if (result) return result;
        }
        return null;
    }

    async uploadImage(filename: string, base64: string) {
        try {
            const file: File = this.base64ToFile(base64, filename);
            const form = new FormData();
            form.append("image", file, filename);
            const response = await axios.post(`${API.ComfyUI.upload}`, form);
            return response;
        } catch (err: any) {
            throw new Error(err);
        }
    }

    // Uploads any input file (image, video, audio) into the input folder of ComfyUI.
    // `overwrite` keeps the name stable when an order is submitted again, otherwise ComfyUI
    // would store "name (1).ext" and the graph would point at the old file.
    // Returns the name to put into the graph.
    async uploadFile(filename: string, data: Buffer, mimeType: string): Promise<string> {
        const form = new FormData();
        form.append("image", new File([new Uint8Array(data)], filename, { type: mimeType }), filename);
        form.append("type", "input");
        form.append("overwrite", "true");
        const response = await axios.post(API.ComfyUI.upload, form, {
            maxBodyLength: Infinity,
            maxContentLength: Infinity,
        });
        const name = response?.data?.name;
        const subfolder = response?.data?.subfolder;
        if (typeof name !== "string" || !name.length) return filename;
        return typeof subfolder === "string" && subfolder.length ? `${subfolder}/${name}` : name;
    }

    // Whether ComfyUI still has the job, waiting or running. A job that is in neither the
    // queue nor the history is lost.
    async isQueued(promptId: string): Promise<boolean> {
        const queue = await this.getQueue();
        const has = (items: unknown) =>
            Array.isArray(items) &&
            items.some((item) => Array.isArray(item) && item[1] === promptId);
        return has(queue?.queue_running) || has(queue?.queue_pending);
    }

    base64ToFile(
        base64: string,
        fileName: string,
        mimeType = "image/jpeg",
    ): File {
        const binaryString = atob(base64);
        const bytes = new Uint8Array(binaryString.length);

        for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
        }

        return new File([bytes], fileName, {
            type: mimeType,
        });
    }
}
