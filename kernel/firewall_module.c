#include <linux/module.h>
#include <linux/init.h>
#include <linux/kernel.h>


static int __init firewall_module_init(void)
{
    printk(KERN_INFO "hello world\n");
    printk(KERN_INFO "firewall_module loaded\n");
    return 0;
}

static void __exit firewall_module_exit(void)
{
    printk(KERN_INFO "firewall_module unloaded\n");
}

module_init(firewall_module_init);
module_exit(firewall_module_exit);
MODULE_LICENSE("GPL");
MODULE_AUTHOR("Noam Mazouz");
MODULE_DESCRIPTION("A simple firewall module");