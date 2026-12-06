import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';

/** One call of an HTTP wrapper service and the request it must send. */
export interface HttpContract<S> {
  call: (service: S) => Promise<unknown>;
  method: string;
  url: string;
  body?: unknown;
}

/**
 * Check that each call sends the expected request: method, URL (path
 * parameters encoded) and body. The API is the contract of these services.
 */
export function describeHttpContracts<S>(
  service: Type<S>,
  contracts: Record<string, HttpContract<S>>,
): void {
  describe(`${service.name} requests`, () => {
    let httpMock: HttpTestingController;

    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [provideHttpClient(), provideHttpClientTesting()],
      });
      httpMock = TestBed.inject(HttpTestingController);
    });

    afterEach(() => httpMock.verify());

    it.each(Object.entries(contracts))('%s', async (_name, contract) => {
      const pending = contract.call(TestBed.inject(service));
      const req = httpMock.expectOne(contract.url);
      expect(req.request.method).toBe(contract.method);
      if (contract.body !== undefined) {
        expect(req.request.body).toEqual(contract.body);
      }
      req.flush(null);
      await pending;
    });
  });
}
