import type { Request, Response } from "express";
import type { McpJsonRpcService } from "../../application/services/civicrx/mcp-json-rpc.service.ts";

export class McpController {
  private readonly mcpService: McpJsonRpcService;

  constructor(mcpService: McpJsonRpcService) {
    this.mcpService = mcpService;
  }

  handlePost = async (req: Request, res: Response): Promise<void> => {
    const result = await this.mcpService.handleMessage(req.body);
    if (result.httpStatus === 202 || result.body === null) {
      res.status(202).end();
      return;
    }
    res.status(200).json(result.body);
  };
}
