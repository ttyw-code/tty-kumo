import { DisposableStore } from '@/base/lifecycle.js';
import * as descriptors from '@/platform/instantiation/common/descriptors.js';
import { ServiceCollection } from '@/platform/instantiation/common/serviceCollection.js';
export namespace _util {

  export const serviceIds = new Map<string, ServiceIdentifier<any>>();

  export const DI_TARGET = '$di$target';
  export const DI_DEPENDENCIES = '$di$dependencies';

  export function getServiceDependencies(ctor: any): { id: ServiceIdentifier<any>; index: number; }[] {
    return ctor[DI_DEPENDENCIES] || [];
  }
}


/**
 * 标识类型为 `T` 的服务。
 */
export interface ServiceIdentifier<T> {
  (...args: any[]): void;
  type: T;
}


export function createDecorator<T>(serviceId: string): ServiceIdentifier<T> {

  if (_util.serviceIds.has(serviceId)) {
    return _util.serviceIds.get(serviceId)!;
  }

  const id = <any>function (target: Function, key: string, index: number) {
    if (arguments.length !== 3) {
      throw new Error('@IServiceName-decorator can only be used to decorate a parameter');
    }
    storeServiceDependency(id, target, index);
  };

  id.toString = () => serviceId;

  _util.serviceIds.set(serviceId, id);
  return id;
}

function storeServiceDependency(id: Function, target: Function, index: number): void {
  if ((target as any)[_util.DI_TARGET] === target) {
    (target as any)[_util.DI_DEPENDENCIES].push({ id, index });
  } else {
    (target as any)[_util.DI_DEPENDENCIES] = [{ id, index }];
    (target as any)[_util.DI_TARGET] = target;
  }
}

type BrandedService = { _serviceBrand: undefined; };


export interface ServicesAccessor {
  get<T>(id: ServiceIdentifier<T>): T;
}


export const IInstantiationService = createDecorator<IInstantiationService>('instantiationService');


/**
 * 给定一个元组形式的参数列表，尝试提取开头的非服务参数，
 * 组成单独的元组。
 */
export type GetLeadingNonServiceArgs<TArgs extends any[]> =
  TArgs extends [] ? []
  : TArgs extends [...infer TFirst, BrandedService] ? GetLeadingNonServiceArgs<TFirst>
  : TArgs;

export interface IInstantiationService {

  readonly _serviceBrand: undefined;

  /**
   * 同步创建由该描述符所表示的实例
   */
  createInstance<T>(descriptor: descriptors.SyncDescriptor0<T>): T;
  createInstance<Ctor extends new (...args: any[]) => unknown, R extends InstanceType<Ctor>>(ctor: Ctor, ...args: GetLeadingNonServiceArgs<ConstructorParameters<Ctor>>): R;

  /**
   * 使用服务访问器调用一个函数。
   */
  invokeFunction<R, TS extends any[] = []>(fn: (accessor: ServicesAccessor, ...args: TS) => R, ...args: TS): R;

  /**
   * 创建此服务的子服务，继承当前所有服务，
   * 并添加/覆盖给定的服务。
   *
   * 注意：返回的子服务是 `disposable`，不再使用时应释放它；
   * 这也会释放本服务所创建的所有服务。
   */
  createChild(services: ServiceCollection, store?: DisposableStore): IInstantiationService;

  /**
   * 释放此实例化服务。
   *
   * - 将释放此实例化服务创建的所有服务。
   * - 将释放其所有子服务，但不释放其父服务。
   * - 不会释放传入本服务的已创建服务实例
   * - 不会释放本服务为调用方创建的实例
   */
  dispose(): void;
}