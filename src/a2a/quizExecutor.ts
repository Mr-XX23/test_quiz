import { v4 as uuidv4 } from "uuid";
import type { AgentExecutor, RequestContext, ExecutionEventBus } from "@a2a-js/sdk/server";
import { Task, TaskArtifactUpdateEvent, TaskStatusUpdateEvent } from "@a2a-js/sdk";
import { generateQuizFromPrompt } from "../services/quizService.js";
import OpenAI from "openai";
import config from "../config/index.js";

export class QuizExecutor implements AgentExecutor {
    // Set to track cancelled tasks
    private cancelledTasks = new Set<string>();

    // Method to cancel a using taskid
    public async cancelTask(taskId: string): Promise<void> {
        this.cancelledTasks.add(taskId);
    }

    public async execute(requestContext: RequestContext, eventBus: ExecutionEventBus): Promise<void> {
        const { taskId, contextId } = requestContext;

        // initialize the task status as "submitted"
        const initial: Task = {
            kind: "task",
            id: taskId,
            contextId,
            status: {
                state: "submitted",
                timestamp: new Date().toISOString()
            }
        }

        // Publish the initial task status
        eventBus.publish(initial);

        // get incoming message text
        const incoming = (requestContext as any).request ?? {};
        const message = incoming.message ?? {};
        const parts = message.parts ?? [];
        const textInput = (parts.find((p: any) => p.kind === "text") || {}).text || "";

        try {

            // allow quick cancellation check if task is cancelled before starting
            if (this.cancelledTasks.has(taskId)) {
                const cancelled: TaskStatusUpdateEvent = {
                    kind: "status-update",
                    taskId,
                    contextId,
                    status: { state: "canceled", timestamp: new Date().toISOString() },
                    final: true,
                };
                eventBus.publish(cancelled);
                eventBus.finished();
                this.cancelledTasks.delete(taskId);
                return;
            }

            // create a local OpenAI client for executor (uses same key as config)
            const client = new OpenAI({ apiKey: config.gpt.key });

            // actually generate the quiz using the shared service
            const quiz = await generateQuizFromPrompt(textInput, client);

            // create a artifact to publish an artifact with the quiz
            const artifact: TaskArtifactUpdateEvent = {
                kind: "artifact-update",
                taskId,
                contextId,
                artifact: {
                    artifactId: "quiz-1",
                    name: "quiz.json",
                    parts: [{ kind: "text", text: JSON.stringify(quiz) }],
                },
            };

            // publish the artifact
            eventBus.publish(artifact);

            // final status
            const finalUpdate: TaskStatusUpdateEvent = {
                kind: "status-update",
                taskId,
                contextId,
                status: { state: "completed", timestamp: new Date().toISOString() },
                final: true,
            };
            eventBus.publish(finalUpdate);
            eventBus.finished();

        } catch (error) {
            const failed: TaskStatusUpdateEvent = {
                kind: "status-update",
                taskId,
                contextId,
                status: { state: "failed", timestamp: new Date().toISOString() },
                final: true,
            };
            eventBus.publish(failed);
            eventBus.finished();
        }

    }
}