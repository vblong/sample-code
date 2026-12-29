import schedule from "node-schedule";
import { doJob, getOpenJobs } from "../../../../helper/worker.js";
import { diManager } from "../../../../main.js";
import { DiToken } from "../dependency-injector/service-token.js";
import { ComfyUIWebSocketService } from "../../comfy/comfy-ui-socket.service.js";
import { checkComfyProgress } from "./init-comfy-websocket.js";

export function setupSchedulers() {
    setupTaskRunnerScheduler();
}

export function setupTaskRunnerScheduler() {
    // Checking open jobs & do job
    // Schedule a job to run every 5 seconds
    const job = schedule.scheduleJob("*/5 * * * * *", async () => {
        console.log("Checking open jobs...");
        const openJob = await getOpenJobs();
        if (openJob) {
            doJob(openJob);
            checkComfyProgress();
        } else {
            const comfyUIWebSocketService: ComfyUIWebSocketService = diManager.get(
                DiToken.ComfyUISocket,
            );
            comfyUIWebSocketService.stop();
            ///////////////////////////////
            //  Convert crawled CIVIT AI INTO orders
            ///////////////////////////////
            // TODO ENABLE BACK
            // if (process.env.APP_CRAWL_CIVIT_AI_IMAGES === "true")
            //   convertCivitAIImagesIntoOrder();
        }
    });

    return job;
}
