import { Breadcrumb, BreadcrumbLogLevel, BreadcrumbType, RawBreadcrumb, SessionFiles } from '@backtrace/sdk-core';
import assert from 'assert';
import { WriteStream } from 'fs';
import { Readable, Writable } from 'stream';
import { promisify } from 'util';
import { FileBreadcrumbsStorage } from '../../src/breadcrumbs/FileBreadcrumbsStorage.js';
import { mockStreamFileSystem } from '../_mocks/fileSystem.js';

async function readToEnd(readable: Readable) {
    return new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = [];

        readable.on('error', reject);
        readable.on('data', (chunk) => chunks.push(chunk));
        readable.on('end', () => resolve(Buffer.concat(chunks)));
    });
}

async function loadBreadcrumbs(readable: Readable): Promise<Breadcrumb[]> {
    return (await readToEnd(readable))
        .toString('utf-8')
        .split('\n')
        .filter((n) => !!n)
        .map((x) => {
            try {
                return JSON.parse(x);
            } catch (err) {
                throw new Error(`failed to parse "${x}": ${err}`);
            }
        });
}

const nextTick = promisify(process.nextTick);

describe('FileBreadcrumbsStorage', () => {
    it('should return added breadcrumbs', async () => {
        const fs = mockStreamFileSystem();
        const session = new SessionFiles(fs, '.', { id: 'sessionId', timestamp: Date.now() });

        const breadcrumbs: RawBreadcrumb[] = [
            {
                level: BreadcrumbLogLevel.Info,
                message: 'a',
                type: BreadcrumbType.Manual,
                attributes: {
                    foo: 'bar',
                },
            },
            {
                level: BreadcrumbLogLevel.Debug,
                message: 'b',
                type: BreadcrumbType.Http,
            },
            {
                level: BreadcrumbLogLevel.Warning,
                message: 'c',
                type: BreadcrumbType.Navigation,
                attributes: {},
            },
        ];

        const expectedMain: Breadcrumb[] = [
            {
                id: expect.any(Number),
                level: 'info',
                message: 'a',
                timestamp: expect.any(Number),
                type: 'manual',
                attributes: {
                    foo: 'bar',
                },
            },
            {
                id: expect.any(Number),
                level: 'debug',
                message: 'b',
                timestamp: expect.any(Number),
                type: 'http',
            },
            {
                id: expect.any(Number),
                level: 'warning',
                message: 'c',
                timestamp: expect.any(Number),
                type: 'navigation',
                attributes: {},
            },
        ];

        const storage = new FileBreadcrumbsStorage(session, fs, {
            maximumBreadcrumbs: 100,
        });

        for (const breadcrumb of breadcrumbs) {
            storage.add(breadcrumb);
        }

        // FileBreadcrumbsStorage is asynchronous in nature
        await nextTick();

        const [mainAttachment] = storage.getAttachments();

        const mainStream = mainAttachment.get();
        assert(mainStream);

        const actualMain = await loadBreadcrumbs(mainStream);
        expect(actualMain).toEqual(expectedMain);
    });

    it('should return added breadcrumbs in two attachments', async () => {
        const fs = mockStreamFileSystem();
        const session = new SessionFiles(fs, '.', { id: 'sessionId', timestamp: Date.now() });

        const breadcrumbs: RawBreadcrumb[] = [
            {
                level: BreadcrumbLogLevel.Info,
                message: 'a',
                type: BreadcrumbType.Manual,
                attributes: {
                    foo: 'bar',
                },
            },
            {
                level: BreadcrumbLogLevel.Debug,
                message: 'b',
                type: BreadcrumbType.Http,
            },
            {
                level: BreadcrumbLogLevel.Warning,
                message: 'c',
                type: BreadcrumbType.Navigation,
                attributes: {},
            },
        ];

        const expectedMain: Breadcrumb[] = [
            {
                id: expect.any(Number),
                level: 'warning',
                message: 'c',
                timestamp: expect.any(Number),
                type: 'navigation',
                attributes: {},
            },
        ];

        const expectedFallback: Breadcrumb[] = [
            {
                id: expect.any(Number),
                level: 'info',
                message: 'a',
                timestamp: expect.any(Number),
                type: 'manual',
                attributes: {
                    foo: 'bar',
                },
            },
            {
                id: expect.any(Number),
                level: 'debug',
                message: 'b',
                timestamp: expect.any(Number),
                type: 'http',
            },
        ];

        const storage = new FileBreadcrumbsStorage(session, fs, {
            maximumBreadcrumbs: 4,
        });

        for (const breadcrumb of breadcrumbs) {
            storage.add(breadcrumb);
            await nextTick();
        }

        // FileBreadcrumbsStorage is asynchronous in nature
        await nextTick();

        const [fallbackAttachment, mainAttachment] = storage.getAttachments();

        const mainStream = mainAttachment.get();
        const fallbackStream = fallbackAttachment.get();
        assert(mainStream);
        assert(fallbackStream);

        const actualMain = await loadBreadcrumbs(mainStream);
        const actualFallback = await loadBreadcrumbs(fallbackStream);
        expect(actualMain).toEqual(expectedMain);
        expect(actualFallback).toEqual(expectedFallback);
    });

    it('should return no more than maximumBreadcrumbs breadcrumbs', async () => {
        const fs = mockStreamFileSystem();
        const session = new SessionFiles(fs, '.', { id: 'sessionId', timestamp: Date.now() });

        const breadcrumbs: RawBreadcrumb[] = [
            {
                level: BreadcrumbLogLevel.Info,
                message: 'a',
                type: BreadcrumbType.Manual,
                attributes: {
                    foo: 'bar',
                },
            },
            {
                level: BreadcrumbLogLevel.Debug,
                message: 'b',
                type: BreadcrumbType.Http,
            },
            {
                level: BreadcrumbLogLevel.Warning,
                message: 'c',
                type: BreadcrumbType.Navigation,
                attributes: {},
            },
        ];

        const expectedMain: Breadcrumb[] = [
            {
                id: expect.any(Number),
                level: 'warning',
                message: 'c',
                timestamp: expect.any(Number),
                type: 'navigation',
                attributes: {},
            },
        ];

        const expectedFallback: Breadcrumb[] = [
            {
                id: expect.any(Number),
                level: 'debug',
                message: 'b',
                timestamp: expect.any(Number),
                type: 'http',
            },
        ];

        const storage = new FileBreadcrumbsStorage(session, fs, {
            maximumBreadcrumbs: 2,
        });

        for (const breadcrumb of breadcrumbs) {
            storage.add(breadcrumb);
            await nextTick();
        }

        // FileBreadcrumbsStorage is asynchronous in nature
        await nextTick();

        const [fallbackAttachment, mainAttachment] = storage.getAttachments();

        const mainStream = mainAttachment.get();
        const fallbackStream = fallbackAttachment.get();
        assert(mainStream);
        assert(fallbackStream);

        const actualMain = await loadBreadcrumbs(mainStream);
        const actualFallback = await loadBreadcrumbs(fallbackStream);
        expect(actualMain).toEqual(expectedMain);
        expect(actualFallback).toEqual(expectedFallback);
    });

    it('should return breadcrumbs up to the json size', async () => {
        const fs = mockStreamFileSystem();
        const session = new SessionFiles(fs, '.', { id: 'sessionId', timestamp: Date.now() });

        const breadcrumbs: RawBreadcrumb[] = [
            {
                level: BreadcrumbLogLevel.Debug,
                message: 'a',
                type: BreadcrumbType.Http,
            },
            {
                level: BreadcrumbLogLevel.Debug,
                message: 'b',
                type: BreadcrumbType.Http,
            },
            {
                level: BreadcrumbLogLevel.Debug,
                message: 'c',
                type: BreadcrumbType.Http,
            },
        ];

        const expectedMain: Breadcrumb[] = [
            {
                id: expect.any(Number),
                level: 'debug',
                message: 'c',
                timestamp: expect.any(Number),
                type: 'http',
            },
        ];

        const expectedFallback: Breadcrumb[] = [
            {
                id: expect.any(Number),
                level: 'debug',
                message: 'b',
                timestamp: expect.any(Number),
                type: 'http',
            },
        ];

        const storage = new FileBreadcrumbsStorage(session, fs, {
            maximumBreadcrumbs: 100,
            maximumTotalBreadcrumbsSize: JSON.stringify(expectedMain[0]).length + 10,
        });

        for (const breadcrumb of breadcrumbs) {
            storage.add(breadcrumb);
            await nextTick();
        }

        // FileBreadcrumbsStorage is asynchronous in nature
        await nextTick();

        const [fallbackAttachment, mainAttachment] = storage.getAttachments();

        const mainStream = mainAttachment?.get();
        const fallbackStream = fallbackAttachment?.get();
        assert(mainStream);
        assert(fallbackStream);

        const actualMain = await loadBreadcrumbs(mainStream);
        const actualFallback = await loadBreadcrumbs(fallbackStream);
        expect(actualMain).toEqual(expectedMain);
        expect(actualFallback).toEqual(expectedFallback);
    });

    it('should return attachments with a valid name from getAttachments', async () => {
        const fs = mockStreamFileSystem();
        const session = new SessionFiles(fs, '.', { id: 'sessionId', timestamp: Date.now() });

        const breadcrumbs: RawBreadcrumb[] = [
            {
                level: BreadcrumbLogLevel.Info,
                message: 'a',
                type: BreadcrumbType.Manual,
                attributes: {
                    foo: 'bar',
                },
            },
            {
                level: BreadcrumbLogLevel.Debug,
                message: 'b',
                type: BreadcrumbType.Http,
            },
            {
                level: BreadcrumbLogLevel.Warning,
                message: 'c',
                type: BreadcrumbType.Navigation,
                attributes: {},
            },
        ];

        const storage = new FileBreadcrumbsStorage(session, fs, {
            maximumBreadcrumbs: 4,
        });

        for (const breadcrumb of breadcrumbs) {
            storage.add(breadcrumb);
            await nextTick();
        }

        // FileBreadcrumbsStorage is asynchronous in nature
        await nextTick();

        const [fallbackAttachment, mainAttachment] = storage.getAttachments();

        expect(fallbackAttachment.name).toEqual(expect.stringMatching(/^bt-breadcrumbs-0/));
        expect(mainAttachment.name).toEqual(expect.stringMatching(/^bt-breadcrumbs-1/));
    });

    it('should return attachments with a valid name from getAttachmentProviders', async () => {
        const fs = mockStreamFileSystem();
        const session = new SessionFiles(fs, '.', { id: 'sessionId', timestamp: Date.now() });

        const breadcrumbs: RawBreadcrumb[] = [
            {
                level: BreadcrumbLogLevel.Info,
                message: 'a',
                type: BreadcrumbType.Manual,
                attributes: {
                    foo: 'bar',
                },
            },
            {
                level: BreadcrumbLogLevel.Debug,
                message: 'b',
                type: BreadcrumbType.Http,
            },
            {
                level: BreadcrumbLogLevel.Warning,
                message: 'c',
                type: BreadcrumbType.Navigation,
                attributes: {},
            },
        ];

        const storage = new FileBreadcrumbsStorage(session, fs, {
            maximumBreadcrumbs: 4,
        });

        for (const breadcrumb of breadcrumbs) {
            storage.add(breadcrumb);
            await nextTick();
        }

        // FileBreadcrumbsStorage is asynchronous in nature
        await nextTick();

        const providers = storage.getAttachmentProviders();

        const [fallbackAttachment, mainAttachment] = providers
            .map((v) => v.get())
            .map((v) => (Array.isArray(v) ? v : [v]))
            .filter((f) => !!f)
            .reduce((acc, arr) => [...acc, ...arr], []);

        expect(fallbackAttachment?.name).toEqual(expect.stringMatching(/^bt-breadcrumbs-0/));
        expect(mainAttachment?.name).toEqual(expect.stringMatching(/^bt-breadcrumbs-1/));
    });

    it('should drop breadcrumbs while the breadcrumb file cannot be opened and resume on the next file', async () => {
        const fs = mockStreamFileSystem();
        const session = new SessionFiles(fs, '.', { id: 'sessionId', timestamp: Date.now() });

        let directoryDeleted = false;
        const createWriteStream = fs.createWriteStream.getMockImplementation();
        assert(createWriteStream);
        fs.createWriteStream.mockImplementation((p: string) => {
            if (!directoryDeleted) {
                return createWriteStream(p);
            }

            const stream = new Writable({
                write(chunk, encoding, callback) {
                    process.nextTick(() => callback(new Error(`ENOENT: no such file or directory, open '${p}'`)));
                },
            }) as WriteStream;
            stream.path = p;
            return stream;
        });

        const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
        const storage = new FileBreadcrumbsStorage(session, fs, {
            maximumBreadcrumbs: 4,
        });

        const add = async (message: string) => {
            storage.add({ level: BreadcrumbLogLevel.Info, message, type: BreadcrumbType.Manual });
            await new Promise((resolve) => setImmediate(resolve));
        };

        await add('a');
        await add('b');

        directoryDeleted = true;
        await add('c');
        await add('d');
        await add('e');
        await add('f');

        directoryDeleted = false;
        await add('g');
        await add('h');

        const warnings = warnSpy.mock.calls.map(([message]) => message as string);
        warnSpy.mockRestore();
        expect(warnings).toEqual([expect.stringContaining('failed to save breadcrumbs')]);

        const mainStream = storage.getAttachments().pop()?.get();
        assert(mainStream);

        const actualMain = await loadBreadcrumbs(mainStream);
        expect(actualMain.map((b) => b.message)).toEqual(['g', 'h']);
    });
});
