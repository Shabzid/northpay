package com.northpay.core.nfc.kernel

/**
 * Refuses, in a release build, an uncertified kernel (the sandbox adapter must never process live cards) and
 * any kernel that leaves PIN entry to the app instead of its certified PIN component.
 */
object KernelPolicy {
    class UncertifiedKernelException(message: String) : IllegalStateException(message)

    fun requireAllowed(kernel: SoftPosKernelAdapter, releaseBuild: Boolean): SoftPosKernelAdapter {
        if (releaseBuild && !kernel.descriptor.certified) {
            throw UncertifiedKernelException("Kernel '${kernel.descriptor.id}' is not PCI MPoC certified and cannot run in a release build")
        }
        if (releaseBuild && kernel.pinEntry != PinEntry.KERNEL) {
            throw UncertifiedKernelException("Kernel '${kernel.descriptor.id}' lets the app take the PIN; release builds need the certified PIN component")
        }
        return kernel
    }
}
