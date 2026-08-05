"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const supertest_1 = __importDefault(require("supertest"));
const server_1 = require("../../../../src/adapters/in/http/server");
const firewallRoutes_1 = require("../../../../src/adapters/in/http/routes/firewallRoutes");
const InMemoryRuleRepository_1 = require("../../../../src/adapters/out/persistence/InMemoryRuleRepository");
const AddIpRulesUseCase_1 = require("../../../../src/application/use-cases/AddIpRulesUseCase");
const AddDomainRulesUseCase_1 = require("../../../../src/application/use-cases/AddDomainRulesUseCase");
const AddPortRulesUseCase_1 = require("../../../../src/application/use-cases/AddPortRulesUseCase");
const RemoveRulesUseCase_1 = require("../../../../src/application/use-cases/RemoveRulesUseCase");
const GetRulesUseCase_1 = require("../../../../src/application/use-cases/GetRulesUseCase");
const UpdateRuleStatusUseCase_1 = require("../../../../src/application/use-cases/UpdateRuleStatusUseCase");
const IpController_1 = require("../../../../src/adapters/in/http/controllers/IpController");
const DomainController_1 = require("../../../../src/adapters/in/http/controllers/DomainController");
const PortController_1 = require("../../../../src/adapters/in/http/controllers/PortController");
const RulesController_1 = require("../../../../src/adapters/in/http/controllers/RulesController");
describe('Firewall API E2E Tests', () => {
    let app;
    let repository;
    beforeEach(() => {
        repository = new InMemoryRuleRepository_1.InMemoryRuleRepository();
        const addIpRules = new AddIpRulesUseCase_1.AddIpRulesUseCase(repository);
        const addDomainRules = new AddDomainRulesUseCase_1.AddDomainRulesUseCase(repository);
        const addPortRules = new AddPortRulesUseCase_1.AddPortRulesUseCase(repository);
        const removeRules = new RemoveRulesUseCase_1.RemoveRulesUseCase(repository);
        const getRules = new GetRulesUseCase_1.GetRulesUseCase(repository);
        const updateRuleStatus = new UpdateRuleStatusUseCase_1.UpdateRuleStatusUseCase(repository);
        const ipController = new IpController_1.IpController(addIpRules);
        const domainController = new DomainController_1.DomainController(addDomainRules);
        const portController = new PortController_1.PortController(addPortRules);
        const rulesController = new RulesController_1.RulesController(removeRules, getRules, updateRuleStatus);
        const firewallRoutes = (0, firewallRoutes_1.createFirewallRoutes)(ipController, domainController, portController, rulesController);
        app = (0, server_1.createServer)(firewallRoutes);
    });
    describe('POST /api/firewall/ips', () => {
        it('should add IPs to blacklist', async () => {
            const response = await (0, supertest_1.default)(app)
                .post('/api/firewall/ips')
                .send({ values: ['1.1.1.1', '8.8.8.8'], mode: 'blacklist' })
                .expect(201);
            expect(response.body.status).toBe('success');
            expect(response.body.type).toBe('ip');
            expect(response.body.values).toHaveLength(2);
            expect(response.body.values[0]).toMatchObject({
                id: 1,
                value: '1.1.1.1',
                active: true,
            });
        });
        it('should reject invalid IP', async () => {
            const response = await (0, supertest_1.default)(app)
                .post('/api/firewall/ips')
                .send({ values: ['999.999.999.999'], mode: 'blacklist' })
                .expect(400);
            expect(response.body.status).toBe('error');
            expect(response.body.code).toBe('INVALID_IPV4');
        });
        it('should reject invalid mode', async () => {
            const response = await (0, supertest_1.default)(app)
                .post('/api/firewall/ips')
                .send({ values: ['1.1.1.1'], mode: 'invalid' })
                .expect(400);
            expect(response.body.status).toBe('error');
        });
        it('should reject empty values array', async () => {
            const response = await (0, supertest_1.default)(app)
                .post('/api/firewall/ips')
                .send({ values: [], mode: 'blacklist' })
                .expect(400);
            expect(response.body.status).toBe('error');
        });
    });
    describe('POST /api/firewall/domains', () => {
        it('should add domains to blacklist', async () => {
            const response = await (0, supertest_1.default)(app)
                .post('/api/firewall/domains')
                .send({ values: ['malware.com', 'spam.net'], mode: 'blacklist' })
                .expect(201);
            expect(response.body.status).toBe('success');
            expect(response.body.type).toBe('domain');
            expect(response.body.values).toHaveLength(2);
        });
        it('should reject domain with protocol', async () => {
            const response = await (0, supertest_1.default)(app)
                .post('/api/firewall/domains')
                .send({ values: ['https://example.com'], mode: 'blacklist' })
                .expect(400);
            expect(response.body.status).toBe('error');
            expect(response.body.code).toBe('INVALID_DOMAIN');
        });
    });
    describe('POST /api/firewall/ports', () => {
        it('should add ports to blacklist', async () => {
            const response = await (0, supertest_1.default)(app)
                .post('/api/firewall/ports')
                .send({ values: [22, 23, 3389], mode: 'blacklist' })
                .expect(201);
            expect(response.body.status).toBe('success');
            expect(response.body.type).toBe('port');
            expect(response.body.values).toHaveLength(3);
        });
        it('should reject port out of range', async () => {
            const response = await (0, supertest_1.default)(app)
                .post('/api/firewall/ports')
                .send({ values: [70000], mode: 'blacklist' })
                .expect(400);
            expect(response.body.status).toBe('error');
            expect(response.body.code).toBe('VALIDATION_ERROR');
        });
        it('should reject port 0', async () => {
            const response = await (0, supertest_1.default)(app)
                .post('/api/firewall/ports')
                .send({ values: [0], mode: 'blacklist' })
                .expect(400);
            expect(response.body.status).toBe('error');
        });
    });
    describe('GET /api/firewall/rules', () => {
        it('should return all rules', async () => {
            await (0, supertest_1.default)(app)
                .post('/api/firewall/ips')
                .send({ values: ['1.1.1.1'], mode: 'blacklist' });
            await (0, supertest_1.default)(app)
                .post('/api/firewall/domains')
                .send({ values: ['malware.com'], mode: 'blacklist' });
            const response = await (0, supertest_1.default)(app).get('/api/firewall/rules').expect(200);
            expect(response.body).toHaveProperty('ips');
            expect(response.body).toHaveProperty('domains');
            expect(response.body).toHaveProperty('ports');
            expect(response.body.ips.blacklist).toHaveLength(1);
            expect(response.body.domains.blacklist).toHaveLength(1);
        });
        it('should filter by type', async () => {
            await (0, supertest_1.default)(app)
                .post('/api/firewall/ips')
                .send({ values: ['1.1.1.1'], mode: 'blacklist' });
            const response = await (0, supertest_1.default)(app).get('/api/firewall/rules?type=ip').expect(200);
            expect(response.body).toHaveProperty('ip');
            expect(response.body.ip.blacklist).toHaveLength(1);
        });
    });
    describe('DELETE /api/firewall/rules', () => {
        it('should delete rules by ID', async () => {
            const addResponse = await (0, supertest_1.default)(app)
                .post('/api/firewall/ips')
                .send({ values: ['1.1.1.1', '8.8.8.8'], mode: 'blacklist' });
            const ids = addResponse.body.values.map((v) => v.id);
            const response = await (0, supertest_1.default)(app)
                .delete('/api/firewall/rules')
                .send({ ids: [ids[0]] })
                .expect(200);
            expect(response.body.status).toBe('success');
            expect(response.body.removed).toHaveLength(1);
            expect(response.body.removed[0].id).toBe(ids[0]);
        });
        it('should return 404 when trying to delete non-existent IDs', async () => {
            const response = await (0, supertest_1.default)(app)
                .delete('/api/firewall/rules')
                .send({ ids: [999, 1000] })
                .expect(404);
            expect(response.body.code).toBe('RULES_NOT_FOUND');
            expect(response.body.message).toContain('No rules found');
        });
    });
    describe('PATCH /api/firewall/rules/status', () => {
        it('should update rule status', async () => {
            const addResponse = await (0, supertest_1.default)(app)
                .post('/api/firewall/ips')
                .send({ values: ['1.1.1.1'], mode: 'blacklist' });
            const id = addResponse.body.values[0].id;
            const response = await (0, supertest_1.default)(app)
                .patch('/api/firewall/rules/status')
                .send({ ids: [id], active: false })
                .expect(200);
            expect(response.body.status).toBe('success');
            expect(response.body.updated[0].active).toBe(false);
        });
        it('should return 404 when trying to update non-existent IDs', async () => {
            const response = await (0, supertest_1.default)(app)
                .patch('/api/firewall/rules/status')
                .send({ ids: [999, 1000], active: false })
                .expect(404);
            expect(response.body.code).toBe('RULES_NOT_FOUND');
            expect(response.body.message).toContain('No rules found');
        });
    });
    describe('GET /health', () => {
        it('should return health status', async () => {
            const response = await (0, supertest_1.default)(app).get('/health').expect(200);
            expect(response.body).toEqual({ status: 'ok' });
        });
    });
});
//# sourceMappingURL=api.test.js.map