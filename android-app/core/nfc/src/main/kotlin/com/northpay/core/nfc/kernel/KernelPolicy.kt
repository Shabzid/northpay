package com.northpay.core.nfc.kernel

/** Refuses an uncertified kernel in a release build: the sandbox adapter must never process live cards. */
object KernelPolicy {
    class UncertifiedKernelException(message: String) : IllegalStateException(message)

    fun requireAllowed(kernel: SoftPosKernelAdapter, releaseBuild: Boolean): SoftPosKernelAdapter {
        if (releaseBuild && !kernel.descriptor.certified) {
            throw UncertifiedKernelException("Kernel '${kernel.descriptor.id}' is not PCI MPoC certified and cannot run in a release build")
        }
        return kernel
    }
}
